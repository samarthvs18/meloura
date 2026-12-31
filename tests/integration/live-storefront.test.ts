import { expect, it } from 'vitest';
import type { Product } from '../../packages/contracts/src/catalogue';
import { filtersFor } from '../../apps/storefront/src/browse/live-query';
import { reconcile, totals } from '../../apps/storefront/src/commerce/pricing';

it('normalizes storefront URL filters to exact integer paise and bounded offsets', () => {
  expect(
    filtersFor({
      q: '  Botanical  ',
      pack: '12',
      min: '142.07',
      max: '180',
      offset: '24',
      sort: 'recent',
    }).filters,
  ).toMatchObject({
    search: 'Botanical',
    pieces: 12,
    minPaise: 14207,
    maxPaise: 18000,
    offset: 24,
    sort: 'recent',
  });
  expect(
    filtersFor({
      q: ['repeat', 'query'],
      pack: '1e2',
      min: '24',
      max: '7',
      offset: '10001',
      category: 'unknown',
    }).filters,
  ).toMatchObject({
    search: undefined,
    pieces: undefined,
    minPaise: undefined,
    maxPaise: undefined,
    offset: 0,
    categoryId: undefined,
  });
});

const item: Product = {
  id: 'product',
  slug: 'renamed-chocolate',
  name: 'Renamed chocolate',
  publication: 'published',
  images: [],
  metadata: {},
  variants: [
    { id: 'variant', pieces: 6, pricePaise: 14500, inventory: 'available' },
  ],
};
const stored = (productId: string) =>
  JSON.stringify({
    version: 2,
    lines: [
      {
        productId,
        variantId: 'variant',
        quantity: 2,
        pricePaise: 14999,
      },
    ],
  });

it('retains stable variant references after rename and calculates the pack subtotal from current paise', () => {
  const cart = reconcile(stored(item.id), [item]);
  expect(cart.lines).toMatchObject([
    { slug: 'renamed-chocolate', pricePaise: 14500, variantId: 'variant' },
  ]);
  expect(cart.warnings).toEqual([
    'Renamed chocolate has an updated pack price.',
  ]);
  expect(totals(cart.lines)).toMatchObject({
    packs: 2,
    pieces: 12,
    merchandise: 29000,
  });
});

it('rejects mismatched, withdrawn or unavailable product references before checkout', () => {
  expect(reconcile(stored('wrong'), [item]).lines).toEqual([]);
  expect(
    reconcile(stored(item.id), [{ ...item, publication: 'archived' }]).lines,
  ).toEqual([]);
  const unavailable = reconcile(stored(item.id), [
    { ...item, variants: [{ ...item.variants[0], inventory: 'unavailable' }] },
  ]);
  expect(unavailable.lines).toEqual([]);
  expect(unavailable.warnings).toContain(
    'A selected pack is no longer available.',
  );
});

import { approvedStorageImage } from '../../apps/storefront/src/lib/storage-image';
it('accepts only positive whole pixel dimensions for approved media', () => {
  const image = {
    assetId: '00000000-0000-4000-8000-000000000001',
    alt: 'Sample',
    width: 640,
    height: 320,
  };
  const origin = 'https://media.example.test';
  expect(approvedStorageImage(image, origin).ratio).toBe(2);
  for (const dimension of [
    Infinity,
    NaN,
    0,
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1,
  ]) {
    for (const axis of ['height', 'width'])
      expect(() =>
        approvedStorageImage({ ...image, [axis]: dimension }, origin),
      ).toThrow('Invalid media reference');
  }
});
