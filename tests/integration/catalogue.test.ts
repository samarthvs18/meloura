import { expect, it } from 'vitest';
import {
  products,
  atelier,
} from '../../packages/contracts/src/development-catalogue';
import {
  subtotal,
  startingPrice,
} from '../../packages/contracts/src/catalogue';
it.each([
  ['Ivory Pistachio', [25, 49, 95, 159, 215]],
  ['Hazel Amour', [25, 45, 85, 145, 189]],
  ['Midnight Biscoff', [29, 59, 105, 189, 249]],
  ['The Rum Affair', [25, 45, 89, 155, 205]],
] as const)('preserves menu values for %s', (name, prices) => {
  const variants = products.find((p) => p.name === name)!.variants;
  expect(variants.map((v) => v.pieces)).toEqual([1, 2, 3, 6, 8]);
  expect(variants.map((v) => v.pricePaise)).toEqual(prices.map((p) => p * 100));
});
it('uses selected pack price times pack quantity', () =>
  expect(subtotal(products[0].variants[2], 2)).toBe(19000));
it('keeps pending and unavailable prices out of totals and starting price', () => {
  const v = products[0].variants[0];
  const missing = { ...v, pricePaise: null };
  const sold = { ...v, inventory: 'unavailable' as const };
  expect(subtotal(missing, 1)).toBeNull();
  expect(subtotal(sold, 1)).toBeNull();
  expect(startingPrice([sold, missing])).toBeNull();
  expect(subtotal(v, 0)).toBeNull();
  expect(atelier.productIds).toEqual([]);
});
