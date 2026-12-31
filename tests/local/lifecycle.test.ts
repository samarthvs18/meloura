import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import { requestClient } from '../../apps/api/src/database';
import {
  apiClient,
  lifecycleClient,
  catalogueClient,
  merchandisingClient,
} from '../../packages/api-client/src/index';

it('enforces lifecycle permissions, versioned transitions and collection independence', async () => {
  const owner = await syntheticStaff('owner');
  const users = [owner.cleanup];
  const { db, env } = owner;
  const origin = 'http://127.0.0.1:8787';
  const prefix = 'm37-lifecycle-' + crypto.randomUUID();
  let collectionId: string | undefined;
  let productId: string | undefined;
  const http = (token?: string) =>
    apiClient(origin, {
      transport: async (url, init) => app.request(String(url), init, env),
      token: () => token,
    });
  try {
    const { first, session } = await elevate(env, owner.email, owner.password);
    const ownerLife = lifecycleClient(http(session.access_token));
    const groups = merchandisingClient(http(session.access_token));
    const publicApi = catalogueClient(http()).public;
    const item = await groups.create('collections', {
      name: prefix,
      slug: prefix,
      description: 'Local synthetic collection',
    });
    collectionId = item.id;
    const product = await catalogueClient(
      http(session.access_token),
    ).admin.createProduct({ name: prefix, slug: prefix });
    productId = product.id;
    await groups.add(
      'collections',
      collectionId,
      [productId],
      (await groups.group('collections', collectionId)).updatedAt,
    );
    const revision = (await ownerLife.readiness('collections', collectionId))
      .updatedAt;
    const request = {
      operation: 'publish',
      updatedAt: revision,
      confirmed: true,
    } as const;
    const fulfilment = await syntheticStaff('fulfilment');
    users.push(fulfilment.cleanup);
    const reader = (await elevate(env, fulfilment.email, fulfilment.password))
      .session.access_token;
    const buyer = await syntheticStaff(null);
    users.push(buyer.cleanup);
    const buyerToken = (
      await requestClient(env).auth.signInWithPassword({
        email: buyer.email,
        password: buyer.password,
      })
    ).data.session?.access_token;
    expect(buyerToken).toBeTruthy();
    for (const [token, status] of [
      [undefined, 401],
      [reader, 403],
      [first.access_token, 403],
      [buyerToken, 403],
    ] as const) {
      await expect(
        lifecycleClient(http(token)).update(
          'collections',
          collectionId,
          request,
        ),
      ).rejects.toMatchObject({ status });
    }
    await expect(publicApi.collection(prefix)).rejects.toMatchObject({
      status: 404,
    });
    const race = await Promise.allSettled([
      ownerLife.update('collections', collectionId, request),
      ownerLife.update('collections', collectionId, request),
    ]);
    expect(race.filter((entry) => entry.status === 'fulfilled')).toHaveLength(
      1,
    );
    expect(race.filter((entry) => entry.status === 'rejected')).toEqual([
      expect.objectContaining({
        reason: expect.objectContaining({ status: 409 }),
      }),
    ]);
    expect((await publicApi.collection(prefix)).id).toBe(collectionId);
    expect((await publicApi.collectionProducts(prefix)).items).toEqual([]);
    const publicProof = await requestClient(env, session.access_token).rpc(
      'catalogue_lifecycle_command',
      {
        actor: owner.id,
        kind: 'collections',
        target: collectionId,
        operation: 'unpublish',
        args: {},
        correlation: 'local-test',
      },
    );
    expect(publicProof.error?.code).toBe('42501');
    const current = await ownerLife.readiness('collections', collectionId);
    await ownerLife.update('collections', collectionId, {
      operation: 'unpublish',
      updatedAt: current.updatedAt,
    });
    await expect(publicApi.collection(prefix)).rejects.toMatchObject({
      status: 404,
    });
    expect(
      (
        await db
          .from('collection_products')
          .select('product_id')
          .eq('collection_id', collectionId)
      ).data,
    ).toEqual([{ product_id: productId }]);
    const p = await ownerLife.readiness('products', productId);
    expect(p.blockers).toEqual(
      expect.arrayContaining(['active_pack', 'approved_photo']),
    );
    await expect(
      ownerLife.update('products', productId, {
        operation: 'publish',
        version: p.version!,
        confirmed: true,
      }),
    ).rejects.toMatchObject({ status: 422 });
    const bulk = await ownerLife.bulk({
      operation: 'suspend',
      items: [
        { id: productId, version: p.version! },
        { id: crypto.randomUUID(), version: 1 },
      ],
    });
    expect(bulk.map((entry) => entry.ok)).toEqual([true, false]);
    expect((await ownerLife.readiness('products', productId)).suspended).toBe(
      true,
    );
    expect(
      (
        await db
          .from('staff_members')
          .update({ active: false })
          .eq('user_id', owner.id)
      ).error,
    ).toBeNull();
    await expect(
      ownerLife.update('collections', collectionId, {
        ...request,
        updatedAt: current.updatedAt,
      }),
    ).rejects.toMatchObject({ status: 403 });
  } finally {
    if (collectionId)
      expect(
        (await db.from('collections').delete().eq('id', collectionId)).error,
      ).toBeNull();
    if (productId)
      expect(
        (await db.from('products').delete().eq('id', productId)).error,
      ).toBeNull();
    for (const cleanup of users.reverse()) await cleanup();
  }
});
