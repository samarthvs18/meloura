import { expect, it } from 'vitest';
import {
  catalogueAdmin,
  catalogueReads,
} from '../../apps/api/src/repositories/catalogue';
import { requestClient } from '../../apps/api/src/database';
import { localAuth } from '../../apps/api/test-support/local-staff';
import { products } from '../../packages/contracts/src/development-catalogue';

it.runIf(process.env.MELOURA_TEST_CONFIRMED_CATALOGUE === '1')(
  'reads the fresh confirmed baseline through typed repositories and enforces public visibility',
  async () => {
    const { env, db } = localAuth();
    const admin = catalogueAdmin(db);
    const publicReads = catalogueReads(requestClient(env));
    for (const product of products) {
      const match = await admin.list({ search: product.name, status: 'draft' });
      const row = match.find((item) => item.slug === product.slug);
      expect(row).toMatchObject({ name: product.name, status: 'draft' });
      if (!row) throw Error('Confirmed product missing');
      const variants = await admin.listVariants(row.id);
      expect(variants).toMatchObject(
        product.variants.map(({ pieces, pricePaise }) => ({
          pieces,
          pricePaise,
          active: false,
        })),
      );
      expect(await admin.listImages(row.id)).toEqual([]);
      expect(await publicReads.bySlug(row.slug)).toBeNull();
    }
    expect(await publicReads.collectionBySlug('the-chocolate-menu')).toBeNull();
    expect(
      await publicReads.collectionBySlug('nut-and-fruit-atelier'),
    ).toBeNull();
  },
);
