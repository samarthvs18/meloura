import { Hono } from 'hono';
import { mediaActions, mediaId, mediaRevision } from '@meloura/contracts';
import type { Json } from '@meloura/database';
import { requireStaff } from '../authorization';
import type { Bindings } from '../env';
import { privilegedClient } from '../privileged-database';
import { staffEnvironment } from '../staff-environment';
import { collectionCovers } from './collection-covers';
import { InvalidImage, maxBytes, readBounded, validatedPng } from './png';

const bucket = 'meloura-media';
function revision(value: string | undefined) {
  if (value === undefined) return undefined;
  if (value.length > 1024) return null;
  try {
    const parsed = mediaRevision.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}
type Env = {
  Bindings: Bindings;
  Variables: { verifiedUserId: string; requestId: string };
};
export const mediaRoutes = new Hono<Env>();
mediaRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  if (!staffEnvironment(c.env, c.req.url)) return c.notFound();
  if (c.req.method === 'POST' && c.env.APP_ENV === 'staging-local')
    return c.json({ error: 'Staging media is read-only.' }, 403);
  await next();
});
mediaRoutes.onError((_error, c) =>
  c.json(
    { error: 'Media operation unavailable', requestId: c.get('requestId') },
    503,
  ),
);
mediaRoutes.get('/public/:id', async (c) => {
  const key = mediaId.safeParse(c.req.param('id'));
  if (!key.success) return c.notFound();
  const db = privilegedClient(c.env);
  const result = await db
    .from('product_images')
    .select('object_path,products!inner(status),media_assets!inner(state)')
    .eq('media_asset_id', key.data)
    .eq('bucket', bucket)
    .eq('published', true)
    .is('archived_at', null)
    .eq('products.status', 'published')
    .eq('media_assets.state', 'attached')
    .maybeSingle();
  if (result.error) return c.json({ error: 'Image service unavailable' }, 503);
  if (!result.data) return c.notFound();
  const { data, error } = await db.storage
    .from(bucket)
    .download(result.data.object_path);
  if (error || !data) return c.notFound();
  return c.body(data.stream(), 200, { 'Content-Type': 'image/png' });
});
mediaRoutes.use('/manage/*', requireStaff('media.manage'));
mediaRoutes.get('/manage/products', async (c) => {
  const db = privilegedClient(c.env);
  const result = await db
    .from('products')
    .select('id,name,status')
    .neq('status', 'archived')
    .order('name')
    .order('id')
    .limit(100);
  return result.error
    ? c.json(
        { error: 'Catalogue unavailable', requestId: c.get('requestId') },
        503,
      )
    : c.json(result.data);
});
mediaRoutes.get('/manage/products/:id', async (c) => {
  const key = mediaId.safeParse(c.req.param('id'));
  if (!key.success) return c.notFound();
  const result = await privilegedClient(c.env)
    .from('product_images')
    .select(
      'id,media_asset_id,alt_text,width,height,published,is_primary,sort_order,updated_at,media_assets!product_image_media_product(bytes,state)',
    )
    .eq('product_id', key.data)
    .is('archived_at', null)
    .order('sort_order')
    .order('id')
    .limit(100);
  return result.error
    ? c.json(
        { error: 'Gallery unavailable', requestId: c.get('requestId') },
        503,
      )
    : c.json(result.data);
});
mediaRoutes.get('/manage/preview/:id', async (c) => {
  const key = mediaId.safeParse(c.req.param('id'));
  if (!key.success) return c.notFound();
  const db = privilegedClient(c.env);
  const asset = await db
    .from('media_assets')
    .select('object_path')
    .eq('id', key.data)
    .eq('state', 'attached')
    .maybeSingle();
  if (asset.error) return c.json({ error: 'Preview unavailable' }, 503);
  if (!asset.data) return c.notFound();
  const { data, error } = await db.storage
    .from(bucket)
    .download(asset.data.object_path);
  return error || !data
    ? c.notFound()
    : c.body(data.stream(), 200, { 'Content-Type': 'image/png' });
});
mediaRoutes.post('/manage/products/:id/upload', async (c) => {
  const product = mediaId.safeParse(c.req.param('id')),
    replacement = c.req.query('replace');
  const replaceId =
    replacement === undefined ? null : mediaId.safeParse(replacement);
  const expected = revision(c.req.query('revision'));
  if (
    !product.success ||
    (replaceId && !replaceId.success) ||
    expected === null
  )
    return c.json({ error: 'Invalid product or replacement.' }, 400);
  if (c.req.header('Content-Type') !== 'image/png')
    return c.json({ error: 'Expected normalized PNG bytes.' }, 415);
  if (Number(c.req.header('Content-Length')) > maxBytes)
    return c.json({ error: 'Image exceeds the byte limit.' }, 413);
  const requestId = c.get('requestId');
  let image;
  try {
    image = await validatedPng(await readBounded(c.req.raw.body, maxBytes));
  } catch (e) {
    return c.json(
      {
        error:
          e instanceof InvalidImage ? e.message : 'Image upload interrupted.',
        requestId,
      },
      422,
    );
  }
  const db = privilegedClient(c.env);
  const assetId = crypto.randomUUID(),
    imageId = replaceId?.data ?? null;
  const path = `products/${product.data}/${assetId}/normalized.png`;
  const command = (operation: string, args: Json) =>
    db.rpc('product_media_command', {
      actor: c.get('verifiedUserId'),
      product: product.data,
      operation,
      args,
      correlation: requestId,
    });
  const staged = await command('stage', {
    assetId,
    imageId,
    width: image.width,
    height: image.height,
    bytes: image.bytes.length,
    ...(expected ? { revision: expected } : {}),
  });
  if (staged.error)
    return c.json(
      { error: 'Upload target or quota rejected.', requestId },
      409,
    );
  const uploaded = await db.storage.from(bucket).upload(path, image.bytes, {
    upsert: false,
    contentType: 'image/png',
    cacheControl: '0',
  });
  if (uploaded.error) {
    await command('fail', { assetId, imageId });
    return c.json({ error: 'Storage write failed.', requestId }, 503);
  }
  const attached = await command('attach', {
    assetId,
    imageId,
    ...(expected ? { revision: expected } : {}),
  });
  if (attached.error)
    return c.json(
      { error: 'Upload is private and awaiting reconciliation.', requestId },
      409,
    );
  return c.json({ id: assetId }, 201);
});
mediaRoutes.post('/manage/products/:id/actions', async (c) => {
  const product = mediaId.safeParse(c.req.param('id')),
    action = mediaActions.safeParse(
      await readBounded(c.req.raw.body, 4096)
        .then((bytes) => JSON.parse(new TextDecoder().decode(bytes)))
        .catch(() => null),
    );
  const expected = revision(c.req.query('revision'));
  if (!product.success || !action.success || expected === null)
    return c.json({ error: 'Invalid gallery operation.' }, 400);
  const { operation, ...args } = action.data;
  const result = await privilegedClient(c.env).rpc('product_media_command', {
    actor: c.get('verifiedUserId'),
    product: product.data,
    operation,
    args: { ...args, ...(expected ? { revision: expected } : {}) },
    correlation: c.get('requestId'),
  });
  return result.error
    ? c.json(
        {
          error: 'Gallery changed or the action is not allowed.',
          requestId: c.get('requestId'),
        },
        409,
      )
    : c.json({ id: result.data });
});
mediaRoutes.get('/manage/products/:id/report', async (c) => {
  const product = mediaId.safeParse(c.req.param('id'));
  if (!product.success) return c.notFound();
  const db = privilegedClient(c.env);
  const [rows, objects] = await Promise.all([
    db
      .from('media_assets')
      .select('id,state,bytes,created_at')
      .eq('product_id', product.data)
      .order('created_at', { ascending: false })
      .limit(101),
    db.storage.from(bucket).list('products/' + product.data, { limit: 101 }),
  ]);
  if (rows.error || objects.error)
    return c.json({ error: 'Unable to inspect media usage.' }, 503);
  const truncated = rows.data.length > 100 || objects.data.length > 100;
  const ids = new Set(rows.data.map((r) => r.id)),
    prefixes = new Set(objects.data.map((o) => o.name));
  const older = Date.now() - 24 * 3600 * 1000;
  return c.json({
    assets: rows.data.length,
    recordedBytes: rows.data.reduce((n, r) => n + r.bytes, 0),
    review: rows.data
      .filter((r) => r.state !== 'attached' && Date.parse(r.created_at) < older)
      .map(({ id, state }) => ({ id, state })),
    untrackedPrefixes: truncated
      ? []
      : [...prefixes].filter(
          (id) => mediaId.safeParse(id).success && !ids.has(id),
        ),
    missingPrefixes: truncated
      ? []
      : rows.data
          .filter((r) => r.state === 'attached' && !prefixes.has(r.id))
          .map((r) => r.id),
    truncated,
  });
});

mediaRoutes.route('/', collectionCovers);
