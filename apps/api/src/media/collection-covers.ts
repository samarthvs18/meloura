import { Hono } from 'hono';
import {
  coverAction,
  coverGallery,
  coverTimestamp,
  mediaId,
} from '@meloura/contracts';
import type { Json } from '@meloura/database';
import type { Bindings } from '../env';
import { privilegedClient } from '../privileged-database';
import { InvalidImage, maxBytes, readBounded, validatedPng } from './png';

type Env = {
  Bindings: Bindings;
  Variables: { verifiedUserId: string; requestId: string };
};
const bucket = 'meloura-media';
export const collectionCovers = new Hono<Env>();

collectionCovers.get('/cover/:id', async (c) => {
  const id = mediaId.safeParse(c.req.param('id'));
  if (!id.success) return c.notFound();
  const db = privilegedClient(c.env);
  const { data, error } = await db
    .from('collection_cover_assets')
    .select('object_path,collections!inner(status)')
    .eq('id', id.data)
    .eq('state', 'published')
    .eq('collections.status', 'published')
    .maybeSingle();
  if (error) return c.json({ error: 'Cover unavailable' }, 503);
  if (!data) return c.notFound();
  const object = await db.storage.from(bucket).download(data.object_path);
  return object.error
    ? c.notFound()
    : c.body(object.data.stream(), 200, { 'Content-Type': 'image/png' });
});
collectionCovers.get('/manage/cover-preview/:id', async (c) => {
  const id = mediaId.safeParse(c.req.param('id'));
  if (!id.success) return c.notFound();
  const db = privilegedClient(c.env);
  const { data, error } = await db
    .from('collection_cover_assets')
    .select('object_path')
    .eq('id', id.data)
    .in('state', ['draft', 'published'])
    .maybeSingle();
  if (error) return c.json({ error: 'Cover unavailable' }, 503);
  if (!data) return c.notFound();
  const object = await db.storage.from(bucket).download(data.object_path);
  return object.error
    ? c.notFound()
    : c.body(object.data.stream(), 200, { 'Content-Type': 'image/png' });
});
collectionCovers.get('/manage/collections/:id', async (c) => {
  const id = mediaId.safeParse(c.req.param('id'));
  if (!id.success) return c.notFound();
  const db = privilegedClient(c.env);
  const [parent, assets] = await Promise.all([
    db.from('collections').select('updated_at').eq('id', id.data).maybeSingle(),
    db
      .from('collection_cover_assets')
      .select('id,width,height,bytes,state,alt')
      .eq('collection_id', id.data)
      .in('state', ['draft', 'published'])
      .order('state')
      .limit(2),
  ]);
  if (parent.error || assets.error)
    return c.json({ error: 'Covers unavailable' }, 503);
  if (!parent.data) return c.notFound();
  return c.json(
    coverGallery.parse({
      updatedAt: parent.data.updated_at,
      items: assets.data,
    }),
  );
});
collectionCovers.post('/manage/collections/:id/upload', async (c) => {
  const id = mediaId.safeParse(c.req.param('id'));
  const updatedAt = coverTimestamp.safeParse(c.req.query('updatedAt'));
  if (!id.success || !updatedAt.success)
    return c.json({ error: 'Invalid collection or revision' }, 400);
  if (c.env.APP_ENV !== 'development')
    return c.json({ error: 'Media is read-only' }, 403);
  if (c.req.header('Content-Type') !== 'image/png')
    return c.json({ error: 'Expected normalized PNG' }, 415);
  let image;
  try {
    image = await validatedPng(await readBounded(c.req.raw.body, maxBytes));
  } catch (error) {
    return c.json(
      {
        error:
          error instanceof InvalidImage ? error.message : 'Upload interrupted',
      },
      422,
    );
  }
  const db = privilegedClient(c.env);
  const assetId = crypto.randomUUID();
  const args = { assetId, updatedAt: updatedAt.data };
  const command = (operation: string, fields: Json) =>
    db.rpc('collection_cover_command', {
      actor: c.get('verifiedUserId'),
      target: id.data,
      operation,
      args: fields,
      correlation: c.get('requestId'),
    });
  const staged = await command('stage', {
    ...args,
    width: image.width,
    height: image.height,
    bytes: image.bytes.length,
  });
  if (staged.error)
    return c.json({ error: 'Collection changed or media quota reached' }, 409);
  const upload = await db.storage
    .from(bucket)
    .upload(
      'collections/' + id.data + '/' + assetId + '/normalized.png',
      image.bytes,
      {
        contentType: 'image/png',
        upsert: false,
        cacheControl: '0',
      },
    );
  if (upload.error) {
    await command('fail', args);
    return c.json({ error: 'Storage write failed' }, 503);
  }
  const attached = await command('attach', args);
  if (attached.error)
    return c.json(
      { error: 'Cover remains private and needs reconciliation' },
      409,
    );
  return c.json({ id: assetId }, 201);
});
collectionCovers.post('/manage/collections/:id/actions', async (c) => {
  const id = mediaId.safeParse(c.req.param('id'));
  if (c.env.APP_ENV !== 'development')
    return c.json({ error: 'Media is read-only' }, 403);
  const parsed = coverAction.safeParse(
    await readBounded(c.req.raw.body, 4096)
      .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)))
      .catch(() => null),
  );
  if (!id.success || !parsed.success)
    return c.json({ error: 'Invalid cover operation' }, 400);
  const { operation, ...args } = parsed.data;
  const { data, error } = await privilegedClient(c.env).rpc(
    'collection_cover_command',
    {
      actor: c.get('verifiedUserId'),
      target: id.data,
      operation,
      args,
      correlation: c.get('requestId'),
    },
  );
  return error
    ? c.json({ error: 'Cover changed or action is unavailable' }, 409)
    : c.json({ id: data });
});
