import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import { requestClient } from '../../apps/api/src/database';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import {
  apiClient,
  catalogueClient,
} from '../../packages/api-client/src/index';

it('serves the real catalogue and executes audited, versioned staff commands', async () => {
  const staff = await syntheticStaff('manager');
  const handles = [staff.cleanup];
  const products: string[] = [];
  const collections: string[] = [];
  const { db, env } = staff;
  const name = 'm31-' + crypto.randomUUID();
  const origin = 'http://127.0.0.1:8787';
  const transport: typeof fetch = async (url, init) =>
    app.request(String(url), init, env);
  const client = (token?: string) =>
    catalogueClient(apiClient(origin, { transport, token: () => token }));
  const publicApi = client().public;
  const request = (
    path: string,
    token?: string,
    method = 'GET',
    data?: object,
  ) =>
    app.request(
      origin + path,
      {
        method,
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          ...(data ? { 'Content-Type': 'application/json' } : {}),
        },
        ...(data ? { body: JSON.stringify(data) } : {}),
      },
      env,
    );
  try {
    const { session, first } = await elevate(env, staff.email, staff.password);
    const token = session.access_token;
    const admin = client(token).admin;
    for (const path of ['/v1/admin/products', '/v1/admin/collections']) {
      expect((await request(path)).status).toBe(401);
      expect((await request(path, first.access_token)).status).toBe(403);
    }
    const customer = await syntheticStaff(null);
    handles.push(customer.cleanup);
    const buyer = await requestClient(env).auth.signInWithPassword({
      email: customer.email,
      password: customer.password,
    });
    expect(
      (await request('/v1/admin/products', buyer.data.session?.access_token))
        .status,
    ).toBe(403);
    const reader = await syntheticStaff('fulfilment');
    handles.push(reader.cleanup);
    const readerToken = (await elevate(env, reader.email, reader.password))
      .session.access_token;
    expect((await request('/v1/admin/products', readerToken)).status).toBe(200);
    expect(
      (
        await request('/v1/admin/products', readerToken, 'POST', {
          name,
          slug: name,
        })
      ).status,
    ).toBe(403);

    const p = await admin.createProduct({
      name,
      slug: name,
      packaging: 'Synthetic fixture only',
    });
    products.push(p.id);
    const hidden = await admin.createProduct({
      name: name + ' hidden',
      slug: name + '-hidden',
    });
    products.push(hidden.id);
    const draft = await admin.product(p.id);
    expect(
      (await admin.productSummaries({ productId: p.id })).items,
    ).toMatchObject([
      {
        id: p.id,
        status: 'draft',
        variantCount: 0,
        collectionCount: 0,
        image: null,
        startingPricePaise: null,
      },
    ]);
    expect((await admin.productCounts()).draft).toBeGreaterThanOrEqual(2);

    expect(draft).toMatchObject({
      status: 'draft',
      availability: 'unavailable',
      variants: [],
      images: [],
      ingredients: null,
      packaging: 'Synthetic fixture only',
    });
    expect(await publicApi.products({ search: name })).toMatchObject({
      items: [],
    });
    await expect(publicApi.product(name)).rejects.toMatchObject({
      status: 404,
    });
    await expect(
      admin.createProduct({ name, slug: name }),
    ).rejects.toMatchObject({ status: 409 });
    expect(
      (
        await request('/v1/admin/products/' + p.id, token, 'PATCH', {
          version: draft.version,
          status: 'published',
        })
      ).status,
    ).toBe(400);
    const renamed = name + '-renamed';
    const attempts = await Promise.all([
      request('/v1/admin/products/' + p.id, token, 'PATCH', {
        version: draft.version,
        slug: renamed,
        featured: true,
      }),
      request('/v1/admin/products/' + p.id, token, 'PATCH', {
        version: draft.version,
        slug: renamed,
        featured: true,
      }),
    ]);
    expect(attempts.map((r) => r.status).sort()).toEqual([200, 409]);

    const twelve = await admin.createVariant(p.id, {
      name: 'Twelve',
      sku: name + '-12',
      pieces: 12,
      pricePaise: 17905,
    });
    await admin.createVariant(p.id, {
      name: 'Nineteen',
      sku: name + '-19',
      pieces: 19,
      pricePaise: 8000,
    });
    const original = (await admin.variants(p.id)).items.find(
      (v) => v.id === twelve.id,
    )!;
    expect(original).toMatchObject({
      state: 'inactive',
      inventory: 'unconfigured',
      pricePaise: 17905,
    });
    await admin.updateVariant(twelve.id, {
      updatedAt: original.updatedAt,
      pricePaise: 18007,
    });
    await expect(
      admin.updateVariant(twelve.id, {
        updatedAt: original.updatedAt,
        pricePaise: 1,
      }),
    ).rejects.toMatchObject({ status: 409 });
    await expect(
      admin.createVariant(p.id, {
        name: 'Duplicate',
        sku: name + '-dup',
        pieces: 12,
        pricePaise: 100,
      }),
    ).rejects.toMatchObject({ status: 409 });

    const draftPack = (await admin.variants(p.id, { sku: name + '-19' }))
      .items[0];
    await admin.updateVariant(draftPack.id, {
      updatedAt: draftPack.updatedAt,
      sku: name + '-19-corrected',
    });
    expect(
      (await admin.variants(p.id, { sku: name + '-19-corrected' })).items,
    ).toEqual([
      expect.objectContaining({
        id: draftPack.id,
        pieces: 19,
        pricePaise: 8000,
      }),
    ]);

    const variantPath = '/v1/admin/variants/' + twelve.id;
    const currentPacks = (await admin.variants(p.id, { sku: name + '-12' }))
      .items;
    expect(currentPacks).toEqual([
      expect.objectContaining({ id: twelve.id, pricePaise: 18007 }),
    ]);
    for (const [credential, status] of [
      [undefined, 401],
      [buyer.data.session?.access_token, 403],
      [readerToken, 403],
      [first.access_token, 403],
    ] as const) {
      expect(
        (
          await request(variantPath, credential, 'PATCH', {
            updatedAt: currentPacks[0].updatedAt,
            pricePaise: 100,
          })
        ).status,
      ).toBe(status);
    }
    for (const protectedField of [
      { active: true },
      { pieces: 7 },
      { currency: 'USD' },
      { pricePaise: 0 },
    ]) {
      expect(
        (
          await request(variantPath, token, 'PATCH', {
            updatedAt: currentPacks[0].updatedAt,
            ...protectedField,
          })
        ).status,
      ).toBe(400);
    }
    expect((await admin.variants(p.id, { sku: name + '-12' })).items).toEqual(
      currentPacks,
    );

    if (process.env.MELOURA_M34_MEASURE === '1') {
      await admin.variants(p.id);
      const samples: number[] = [];
      for (let index = 0; index < 15; index++) {
        const start = performance.now();
        await admin.variants(p.id);
        samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      process.stdout.write(
        'Local variant listing (n=15), median/P95 (ms): ' +
          samples[7].toFixed(2) +
          ' / ' +
          samples[14].toFixed(2) +
          '\n',
      );
    }

    const firstGroup = await admin.createCollection({
      name,
      slug: name,
      description: 'Synthetic',
    });
    collections.push(firstGroup.id);
    const secondGroup = await admin.createCollection({
      name: name + ' atelier',
      slug: name + '-info',
      informational: true,
    });
    collections.push(secondGroup.id);
    const group = await admin.collection(firstGroup.id);
    await admin.updateCollection(group.id, {
      updatedAt: group.updatedAt,
      position: 4,
    });
    await admin.setMembership(firstGroup.id, p.id, { position: 10 });
    await admin.setMembership(firstGroup.id, hidden.id, { position: 11 });
    await admin.setMembership(secondGroup.id, p.id, { position: 0 });
    expect((await admin.product(p.id)).collectionIds).toEqual(
      expect.arrayContaining([firstGroup.id, secondGroup.id]),
    );
    expect(await admin.collectionProducts(firstGroup.id)).toMatchObject({
      items: [expect.anything(), expect.anything()],
    });
    await admin.removeMembership(secondGroup.id, p.id);
    expect(
      (
        await admin.products({
          search: name,
          inventory: 'unconfigured',
          collectionId: firstGroup.id,
          limit: 1,
        })
      ).items,
    ).toHaveLength(1);
    expect(
      (await admin.products({ search: name, inventory: 'configured' })).items,
    ).toEqual([]);

    // Public fixtures are published only inside this bounded local test.
    expect(
      (await db.from('products').update({ status: 'published' }).eq('id', p.id))
        .error,
    ).toBeNull();
    expect(
      (
        await db
          .from('product_variants')
          .update({ active: true })
          .eq('id', twelve.id)
      ).error,
    ).toBeNull();
    expect(
      (
        await db
          .from('collections')
          .update({ status: 'published' })
          .in('id', collections)
      ).error,
    ).toBeNull();
    expect(await publicApi.product(renamed)).toMatchObject({
      id: p.id,
      availability: 'unavailable',
      images: [],
      variants: [{ pieces: 12, pricePaise: 18007 }],
      collectionIds: [firstGroup.id],
    });
    expect(
      await publicApi.products({
        search: name,
        collectionId: firstGroup.id,
        pieces: 12,
        minPaise: 18000,
        limit: 1,
        sort: 'name',
      }),
    ).toMatchObject({
      items: [{ id: p.id, startingPricePaise: 18007 }],
      limit: 1,
      nextOffset: 1,
    });
    expect(
      await publicApi.products({ search: name, pieces: 12, maxPaise: 17999 }),
    ).toMatchObject({ items: [] });
    expect(await publicApi.products({ search: name, offset: 1 })).toMatchObject(
      { items: [] },
    );
    expect(await publicApi.collectionProducts(name)).toMatchObject({
      items: [{ id: p.id }],
    });
    expect(await publicApi.collection(name + '-info')).toMatchObject({
      informational: true,
      image: null,
    });
    expect(await publicApi.collectionProducts(name + '-info')).toMatchObject({
      items: [],
    });
    expect(
      (await publicApi.featured()).items.some((row) => row.id === p.id),
    ).toBe(true);
    expect((await publicApi.filters()).packSizes).toContain(12);
    expect(
      (await request('/v1/catalogue/products?limit=3&limit=4')).status,
    ).toBe(400);
    expect((await request('/v1/catalogue/products?bogus=1')).status).toBe(400);
    expect((await request('/v1/catalogue/products?limit=1e2')).status).toBe(
      400,
    );
    const detail = await publicApi.product(renamed);
    expect(detail).not.toHaveProperty('ingredients');
    expect(detail.variants[0]).not.toHaveProperty('sku');
    const live = (await admin.variants(p.id)).items.find(
      (v) => v.id === twelve.id,
    )!;
    await admin.archiveVariant(twelve.id, { updatedAt: live.updatedAt });
    expect((await publicApi.product(renamed)).variants).toEqual([]);
    const current = await admin.product(p.id);
    await admin.archiveProduct(p.id, { version: current.version });
    await expect(publicApi.product(renamed)).rejects.toMatchObject({
      status: 404,
    });
    expect((await admin.variants(p.id)).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: twelve.id,
          state: 'archived',
          pricePaise: 18007,
        }),
      ]),
    );
    const archiveGroup = await admin.collection(secondGroup.id);
    await admin.archiveCollection(secondGroup.id, {
      updatedAt: archiveGroup.updatedAt,
    });
    await expect(publicApi.collection(name + '-info')).rejects.toMatchObject({
      status: 404,
    });

    const audit = await db
      .from('audit_logs')
      .select('action,request_id,before_data,after_data')
      .eq('actor_id', staff.id);
    expect(audit.error).toBeNull();
    expect(audit.data?.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        'product_create',
        'product_update',
        'product_archive',
        'variant_update',
        'variant_archive',
        'collection_archive',
        'membership_set',
        'membership_remove',
      ]),
    );
    expect(audit.data?.every((row) => Boolean(row.request_id))).toBe(true);
    expect(
      (
        await requestClient(env, token).rpc('catalogue_command', {
          actor: staff.id,
          args: {},
          correlation: 'test',
          operation: 'product_create',
          target: p.id,
        })
      ).error,
    ).toBeTruthy();
    expect(
      (
        await db
          .from('staff_members')
          .update({ active: false })
          .eq('user_id', staff.id)
      ).error,
    ).toBeNull();
    expect((await request('/v1/admin/products', token)).status).toBe(403);
  } finally {
    if (collections.length)
      expect(
        (await db.from('collections').delete().in('id', collections)).error,
      ).toBeNull();
    if (products.length) {
      expect(
        (await db.from('product_variants').delete().in('product_id', products))
          .error,
      ).toBeNull();
      expect(
        (await db.from('products').delete().in('id', products)).error,
      ).toBeNull();
    }
    for (const cleanup of handles) await cleanup();
  }
}, 60000);

it.runIf(process.env.MELOURA_TEST_CONFIRMED_CATALOGUE === '1')(
  'reads all exact initial prices through authorized catalogue HTTP',
  async () => {
    const staff = await syntheticStaff('fulfilment');
    try {
      const { session } = await elevate(staff.env, staff.email, staff.password);
      const client = catalogueClient(
        apiClient('http://127.0.0.1:8787', {
          token: () => session.access_token,
          transport: async (url, init) =>
            app.request(String(url), init, staff.env),
        }),
      );
      const expected: Record<string, number[]> = {
        'ivory-pistachio': [2500, 4900, 9500, 15900, 21500],
        'hazel-amour': [2500, 4500, 8500, 14500, 18900],
        'midnight-biscoff': [2900, 5900, 10500, 18900, 24900],
        'the-rum-affair': [2500, 4500, 8900, 15500, 20500],
      };
      if (process.env.MELOURA_M33_MEASURE === '1') {
        const timings: number[] = [];
        for (let i = 0; i < 16; i++) {
          const start = performance.now();
          await client.admin.productSummaries({ limit: 20 });
          if (i) timings.push(performance.now() - start);
        }
        timings.sort((a, b) => a - b);
        process.stdout.write(
          'Staff summary with auth and local DB, n=15: median ' +
            timings[7].toFixed(2) +
            ' ms, P95 ' +
            timings[14].toFixed(2) +
            ' ms\n',
        );
      }
      const listed = await client.admin.products({
        status: 'draft',
        limit: 100,
      });
      const confirmed = listed.items.filter((p) =>
        Object.hasOwn(expected, p.slug),
      );
      expect(confirmed).toHaveLength(4);
      for (const product of confirmed) {
        expect(product.variants.map((v) => v.pieces)).toEqual([1, 2, 3, 6, 8]);
        expect(product.variants.map((v) => v.pricePaise)).toEqual(
          expected[product.slug],
        );
        expect(product.variants.every((v) => v.state === 'inactive')).toBe(
          true,
        );
        await expect(client.public.product(product.slug)).rejects.toMatchObject(
          { status: 404 },
        );
      }
    } finally {
      await staff.cleanup();
    }
  },
  30000,
);
