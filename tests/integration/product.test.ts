import { expect, it } from 'vitest';
import {
  products,
  collections,
} from '../../packages/contracts/src/development-catalogue';
import {
  chooseVariant,
  createLine,
  mergeLine,
  primaryIndex,
  purchase,
  relatedProducts,
  resolveProduct,
} from '../../apps/storefront/src/product/model';
const p = products[1];
const six = p.variants.find((v) => v.pieces === 6)!;
it('chooses an eligible default, supports additional packs and validates quantities', () => {
  const newPack = { ...six, id: 'test-17', pieces: 17, pricePaise: 10500 };
  const unknown = { ...six, pricePaise: null };
  const disabled = { ...six, inventory: 'unavailable' as const };
  expect(chooseVariant([unknown, disabled, newPack, six], 'bad')).toEqual(
    newPack,
  );
  expect(chooseVariant([unknown, disabled], null)).toBeUndefined();
  expect(purchase(newPack, 2)?.pieces).toBe(34);
  expect(purchase(six, 2)).toEqual({ pieces: 12, subtotal: 29000 });
  for (const q of [0, -1, 1.5, 100, NaN]) expect(purchase(six, q)).toBeNull();
});
it('merges repeat variants and preserves distinct packs', () => {
  const a = createLine(p, six, 2)!;
  const b = createLine(p, p.variants[0], 1)!;
  const twice = mergeLine(mergeLine([], a)!, a)!;
  expect(twice).toEqual([{ variantId: six.id, quantity: 4 }]);
  expect(mergeLine(twice, b)).toHaveLength(2);
  expect(mergeLine(twice, { ...a, quantity: 99 })).toBeNull();
});
it('hides unpublished products and prefers same-collection siblings', () => {
  const extra = { ...p, id: 'new', slug: 'another' };
  const draft = { ...extra, slug: 'draft', publication: 'draft' as const };
  expect(resolveProduct([extra, draft], 'draft')).toBeUndefined();
  expect(resolveProduct([extra], 'another')).toEqual(extra);
  expect(
    relatedProducts([extra, p, products[0], draft], p, collections),
  ).toEqual([products[0], extra]);
});
it('preserves image record order and chooses primary or first', () => {
  const img = {
    id: 'front',
    src: '/test-front',
    alt: 'Test',
    ratio: 1,
    placeholder: true,
  };
  expect(primaryIndex([img, { ...img, id: 'back', primary: true }])).toBe(1);
  expect(primaryIndex([img])).toBe(0);
  expect([img].slice(1)[primaryIndex([])]).toBeUndefined();
});
