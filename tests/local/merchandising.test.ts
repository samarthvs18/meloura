import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import { requestClient } from '../../apps/api/src/database';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import {
  apiClient,
  merchandisingClient,
} from '../../packages/api-client/src/index';

it('enforces live merchandising permissions, revisions and membership integrity', async () => {
  const owner = await syntheticStaff('owner');
  const cleanup = [owner.cleanup];
  const { db, env } = owner;
  const origin = 'http://127.0.0.1:8787';
  const tag = 'm36-roles-' + crypto.randomUUID();
  const records: string[] = [];
  let productId: string | undefined;
  const client = (token?: string) =>
    merchandisingClient(
      apiClient(origin, {
        transport: async (url, init) => app.request(String(url), init, env),
        token: () => token,
      }),
    );
  try {
    const { session, first } = await elevate(env, owner.email, owner.password);
    const admin = client(session.access_token);
    const input = { name: tag, slug: tag };
    const category = await admin.create('categories', input);
    const collection = await admin.create('collections', input);
    records.push(category.id, collection.id);
    expect(await admin.group('categories', category.id)).toMatchObject({
      status: 'draft',
      productCount: 0,
    });
    const fulfilment = await syntheticStaff('fulfilment');
    cleanup.push(fulfilment.cleanup);
    const reader = await elevate(env, fulfilment.email, fulfilment.password);
    const customer = await syntheticStaff(null);
    cleanup.push(customer.cleanup);
    const buyer = await requestClient(env).auth.signInWithPassword({
      email: customer.email,
      password: customer.password,
    });
    expect(buyer.data.session).toBeTruthy();
    for (const [credential, status] of [
      [undefined, 401],
      [first.access_token, 403],
      [reader.session.access_token, 403],
      [buyer.data.session?.access_token, 403],
    ] as const) {
      await expect(
        client(credential).create('categories', {
          name: tag,
          slug: tag + '-denied',
        }),
      ).rejects.toMatchObject({ status });
    }
    await expect(admin.create('categories', input)).rejects.toMatchObject({
      status: 409,
    });
    const fixture = await db
      .from('products')
      .insert({ name: tag, slug: tag })
      .select('id')
      .single();
    expect(fixture.error).toBeNull();
    productId = fixture.data!.id;
    const original = await admin.group('collections', collection.id);
    await admin.add(
      'collections',
      collection.id,
      [productId],
      original.updatedAt,
    );
    await expect(
      admin.update('collections', collection.id, {
        name: 'Stale edit',
        updatedAt: original.updatedAt,
      }),
    ).rejects.toMatchObject({ status: 409 });
    const latest = await admin.group('collections', collection.id);
    expect(latest).toMatchObject({ productCount: 1, name: tag });
    await admin.assign(
      'collections',
      collection.id,
      productId,
      latest.updatedAt,
      4,
    );
    const reordered = await admin.group('collections', collection.id);
    await admin.add(
      'collections',
      collection.id,
      [productId],
      reordered.updatedAt,
    );
    expect(
      (await admin.members('collections', collection.id, {})).items,
    ).toMatchObject([{ id: productId, position: 4 }]);
    if (process.env.MELOURA_M36_MEASURE === '1') {
      await admin.members('collections', collection.id, {});
      const elapsed: number[] = [];
      for (let sample = 0; sample < 15; sample++) {
        const start = performance.now();
        await admin.members('collections', collection.id, {});
        elapsed.push(performance.now() - start);
      }
      elapsed.sort((a, b) => a - b);
      process.stdout.write(
        'Local membership page, n=15, median/p95 ms: ' +
          elapsed[7].toFixed(2) +
          '/' +
          elapsed[14].toFixed(2) +
          '\n',
      );
    }
    const prior = await admin.group('collections', collection.id);
    await admin.remove(
      'collections',
      collection.id,
      productId,
      prior.updatedAt,
    );
    expect(
      (await admin.members('collections', collection.id, {})).items,
    ).toEqual([]);
    expect(
      (
        await db
          .from('products')
          .select('id,status')
          .eq('id', productId)
          .single()
      ).data,
    ).toMatchObject({ id: productId, status: 'draft' });

    const direct = requestClient(env, session.access_token);
    expect((await direct.from('categories').insert(input)).error?.code).toBe(
      '42501',
    );
    expect(
      (await direct.from('collection_cover_assets').select('object_path')).error
        ?.code,
    ).toBe('42501');
    expect(
      (
        await direct.rpc('catalogue_add_members', {
          actor: owner.id,
          target: category.id,
          kind: 'categories',
          args: {},
          correlation: 'local-test',
        })
      ).error?.code,
    ).toBe('42501');
    expect(
      (
        await db
          .from('staff_members')
          .update({ active: false })
          .eq('user_id', owner.id)
      ).error,
    ).toBeNull();
    await expect(
      admin.archive(
        'categories',
        category.id,
        (
          await db
            .from('categories')
            .select('updated_at')
            .eq('id', category.id)
            .single()
        ).data!.updated_at,
      ),
    ).rejects.toMatchObject({ status: 403 });
    expect(
      (
        await db
          .from('categories')
          .select('status')
          .eq('id', category.id)
          .single()
      ).data?.status,
    ).toBe('draft');
  } finally {
    if (records[0])
      expect(
        (await db.from('categories').delete().eq('id', records[0])).error,
      ).toBeNull();
    if (records[1])
      expect(
        (await db.from('collections').delete().eq('id', records[1])).error,
      ).toBeNull();
    if (productId)
      expect(
        (await db.from('products').delete().eq('id', productId)).error,
      ).toBeNull();
    for (const run of cleanup.reverse()) await run();
  }
});
