import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import {
  catalogueAdmin,
  catalogueReads,
} from '../../apps/api/src/repositories/catalogue';
import { requestClient } from '../../apps/api/src/database';
import { privilegedClient } from '../../apps/api/src/privileged-database';
it('supports database-driven catalogue mutations and deny-by-default reads', async () => {
  const status = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const url = new URL(status.API_URL);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw Error('Local stack required');
  const env = {
    APP_ENV: 'test',
    ALLOWED_ORIGINS: 'http://localhost:3000',
    SUPABASE_URL: url.origin,
    SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: status.SECRET_KEY,
  };
  const db = privilegedClient(env),
    admin = catalogueAdmin(db),
    read = catalogueReads(db);
  const tag = 'test-' + crypto.randomUUID();
  const products: string[] = [],
    collections: string[] = [];
  try {
    const p = await admin.create({ name: tag, slug: tag, description: null });
    products.push(p.id);
    const other = await admin.create({
      name: tag + ' other',
      slug: tag + '-other',
    });
    products.push(other.id);
    expect(p.status).toBe('draft');
    expect(await read.bySlug(tag)).toBeNull();
    const v = await admin.createVariant(p.id, {
      name: '17 pieces',
      sku: tag,
      pieces: 17,
      pricePaise: 4900,
      active: true,
    });
    const v2 = await admin.createVariant(p.id, {
      name: '23 pieces',
      sku: tag + '-23',
      pieces: 23,
      pricePaise: 2500,
      active: true,
    });
    await expect(
      admin.createVariant(p.id, {
        name: 'Duplicate',
        sku: tag + '-duplicate',
        pieces: 17,
        pricePaise: 5000,
      }),
    ).rejects.toMatchObject({ code: 'unique' });
    await expect(
      admin.updateVariant(v.id, { pricePaise: -1 }),
    ).rejects.toMatchObject({ code: 'invalid_input' });
    await admin.updateVariant(v.id, { pricePaise: 5100 });
    expect(await admin.listVariants(p.id)).toMatchObject([
      { pieces: 17, pricePaise: 5100 },
      { pieces: 23, pricePaise: 2500 },
    ]);
    await admin.createImage(p.id, {
      bucket: 'synthetic',
      path: tag + '/one',
      primary: true,
      published: true,
    });
    const image = await admin.createImage(p.id, {
      bucket: 'synthetic',
      path: tag + '/two',
      published: true,
    });
    await admin.updateImage(image.id, {
      alt: 'Synthetic placeholder',
      position: 2,
    });
    expect(await admin.listImages(p.id)).toHaveLength(2);
    for (const suffix of ['a', 'b']) {
      const c = await admin.createCollection({
        name: tag + ' ' + suffix,
        slug: tag + '-' + suffix,
        informational: suffix === 'b',
      });
      collections.push(c.id);
      await admin.setMembership({ collectionId: c.id, productId: p.id });
      await admin.updateCollection(c.id, { status: 'published', position: 3 });
      expect(await read.collectionBySlug(c.slug)).toMatchObject({ id: c.id });
    }
    const changed = await admin.update(p.id, p.version, {
      description: 'Synthetic edit',
    });
    await expect(
      admin.update(p.id, p.version, { name: 'Stale' }),
    ).rejects.toMatchObject({ code: 'conflict' });
    const live = await admin.setPublication(p.id, changed.version, 'published');
    await admin.setPublication(other.id, other.version, 'published');
    expect(await read.bySlug(tag)).toMatchObject({
      id: p.id,
      description: 'Synthetic edit',
      images: [],
    });
    expect(
      await read.listPublished({
        search: tag.toUpperCase(),
        collectionId: collections[0],
        pieces: 17,
        minPaise: 5000,
        sort: 'name',
        limit: 1,
      }),
    ).toMatchObject([{ id: p.id, startingPricePaise: 5100 }]);
    expect(
      await read.listPublished({
        search: tag,
        sort: 'name',
        offset: 1,
        limit: 1,
      }),
    ).toMatchObject([{ id: other.id, startingPricePaise: null }]);
    expect(await catalogueReads(requestClient(env)).bySlug(tag)).toMatchObject({
      id: p.id,
    });
    const denied = await requestClient(env)
      .from('products')
      .select('ingredients')
      .eq('id', p.id);
    expect(denied.error?.code).toBe('42501');
    await admin.retireVariant(v2.id);
    expect((await read.bySlug(tag))?.variants.map((v) => v.pieces)).toEqual([
      17,
    ]);
    await admin.setPublication(p.id, live.version, 'archived');
    expect(await read.bySlug(tag)).toBeNull();
    expect(await admin.byId(p.id)).toMatchObject({ status: 'archived' });
  } finally {
    // Deletes target only UUIDs created by this test; no application rows are used.
    for (const key of collections)
      expect(
        (await db.from('collections').delete().eq('id', key)).error,
      ).toBeNull();
    for (const key of products) {
      expect(
        (await db.from('product_images').delete().eq('product_id', key)).error,
      ).toBeNull();
      expect(
        (await db.from('product_variants').delete().eq('product_id', key))
          .error,
      ).toBeNull();
      expect(
        (await db.from('products').delete().eq('id', key)).error,
      ).toBeNull();
    }
  }
});
