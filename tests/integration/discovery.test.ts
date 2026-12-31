import { describe, it, expect } from 'vitest';
import { discover } from '../../apps/storefront/src/browse/query';
import {
  publishedCollections as groups,
  publishedProducts as items,
} from '../../packages/contracts/src/development-catalogue';
import type { Product } from '../../packages/contracts/src/catalogue';
const sample: Product = {
  ...items[0],
  name: 'Synthetic test only',
  id: 'test',
  variants: [
    { id: 'test-12', pieces: 12, inventory: 'unknown', pricePaise: 56700 },
  ],
};
function query(value: string, products = items) {
  return discover(products, groups, new URLSearchParams(value)).map(
    (p) => p.name,
  );
}
describe('menu discovery', () => {
  it('combines name, collection, exact pack and inclusive price range', () =>
    expect(
      query('q=HAZ&collection=the-chocolate-menu&pack=6&min=145&max=145'),
    ).toEqual(['Hazel Amour']));
  it('uses starting price without a pack and selected prices for sorting', () => {
    expect(query('min=29&max=29')).toEqual(['Midnight Biscoff']);
    expect(query('pack=8&sort=asc')).toEqual([
      'Hazel Amour',
      'The Rum Affair',
      'Ivory Pistachio',
      'Midnight Biscoff',
    ]);
    expect(query('pack=8&sort=desc')[0]).toBe('Midnight Biscoff');
    expect(query('sort=name')[0]).toBe('Hazel Amour');
  });
  it('accepts additional sizes and respects publication', () => {
    expect(query('pack=12', [...items, sample])).toEqual([sample.name]);
    expect(query('', [{ ...sample, publication: 'draft' }])).toEqual([]);
    expect(query('collection=nut-and-fruit-atelier')).toEqual([]);
  });
  it('sorts missing prices last and excludes them from bounded ranges', () => {
    const unpriced = {
      ...sample,
      variants: [{ ...sample.variants[0], pricePaise: null }],
    };
    expect(query('min=0', [unpriced])).toEqual([]);
    expect(query('sort=desc', [unpriced, ...items]).at(-1)).toBe(sample.name);
  });
});
