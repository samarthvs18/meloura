import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import {
  apiClient,
  catalogueClient,
  merchandisingClient,
} from '../../packages/api-client/src/index';

it('keeps the winning price and membership when two staff save against the same version', async () => {
  const manager = await syntheticStaff('manager');
  const { db, env } = manager;
  const slug = 'm39-race-' + crypto.randomUUID();
  const cleanup = [manager.cleanup];
  const productIds: string[] = [];
  let variantId: string | undefined;
  let collectionId: string | undefined;
  const failures: unknown[] = [];
  try {
    const colleague = await syntheticStaff('manager');
    cleanup.push(colleague.cleanup);
    const sessions = await Promise.all([
      elevate(env, manager.email, manager.password),
      elevate(env, colleague.email, colleague.password),
    ]);
    const [first, second] = sessions.map(({ session }) =>
      apiClient('http://127.0.0.1:8787', {
        transport: async (url, init) => app.request(String(url), init, env),
        token: () => session.access_token,
      }),
    );
    const adminFirst = catalogueClient(first).admin;
    const adminSecond = catalogueClient(second).admin;
    for (const suffix of ['one', 'two']) {
      const product = await adminFirst.createProduct({
        name: slug + '-' + suffix,
        slug: slug + '-' + suffix,
      });
      productIds.push(product.id);
    }
    const variant = await adminFirst.createVariant(productIds[0], {
      name: 'Synthetic six-piece pack',
      sku: slug,
      pieces: 6,
      pricePaise: 10901,
    });
    variantId = variant.id;
    const [pack] = (await adminFirst.variants(productIds[0])).items;
    expect(pack.id).toBe(variant.id);
    const prices = [12903, 14407];
    const priceRace = await Promise.allSettled(
      [adminFirst, adminSecond].map((admin, index) =>
        admin.updateVariant(variant.id, {
          updatedAt: pack.updatedAt,
          pricePaise: prices[index],
        }),
      ),
    );
    const priceWinner = priceRace.findIndex(
      (result) => result.status === 'fulfilled',
    );
    expect(priceWinner).toBeGreaterThanOrEqual(0);
    expect(priceRace[1 - priceWinner]).toMatchObject({
      status: 'rejected',
      reason: { status: 409 },
    });
    expect((await adminFirst.variants(productIds[0])).items).toEqual([
      expect.objectContaining({
        id: variant.id,
        pieces: 6,
        pricePaise: prices[priceWinner],
      }),
    ]);

    const merchFirst = merchandisingClient(first);
    const merchSecond = merchandisingClient(second);
    const collection = await merchFirst.create('collections', {
      name: slug,
      slug,
    });
    collectionId = collection.id;
    const original = await merchFirst.group('collections', collection.id);
    const memberRace = await Promise.allSettled(
      [merchFirst, merchSecond].map((client, index) =>
        client.add(
          'collections',
          collection.id,
          [productIds[index]],
          original.updatedAt,
        ),
      ),
    );
    const memberWinner = memberRace.findIndex(
      (result) => result.status === 'fulfilled',
    );
    expect(memberWinner).toBeGreaterThanOrEqual(0);
    expect(memberRace[1 - memberWinner]).toMatchObject({
      status: 'rejected',
      reason: { status: 409 },
    });
    expect(
      (await merchFirst.members('collections', collection.id, {})).items,
    ).toEqual([expect.objectContaining({ id: productIds[memberWinner] })]);
  } catch (error) {
    failures.push(error);
  } finally {
    const operations = [
      async () => {
        if (collectionId)
          expect(
            (await db.from('collections').delete().eq('id', collectionId))
              .error,
          ).toBeNull();
      },
      async () => {
        if (variantId)
          expect(
            (await db.from('product_variants').delete().eq('id', variantId))
              .error,
          ).toBeNull();
      },
      async () => {
        if (productIds.length)
          expect(
            (await db.from('products').delete().in('id', productIds)).error,
          ).toBeNull();
      },
      ...cleanup,
    ];
    for (const operation of operations) {
      try {
        await operation();
      } catch (error) {
        failures.push(error);
      }
    }
  }
  if (failures.length === 1) throw failures[0];
  if (failures.length > 1)
    throw new AggregateError(
      failures,
      'Concurrency check or fixture cleanup failed',
    );
}, 30000);
