import { it, expect } from 'vitest';
import { publishedProducts as products } from '../../packages/contracts/src/development-catalogue';
import { guestContact } from '../../packages/contracts/src/checkout';
import { reconcile, totals } from '../../apps/storefront/src/commerce/pricing';
import {
  mockQuotes,
  mockPayment,
  sample,
} from '../../apps/storefront/src/commerce/simulation';
const refs = [
  { variantId: 'ivory-pistachio-6', quantity: 1 },
  { variantId: 'hazel-amour-2', quantity: 2 },
  { variantId: 'midnight-biscoff-8', quantity: 1 },
];
it('totals the exact menu example in paise', () =>
  expect(totals(reconcile(JSON.stringify(refs), products).lines)).toEqual({
    packs: 4,
    pieces: 18,
    merchandise: 49800,
    payable: 49800,
  }));
it('reconciles version, quantity, price and unavailable catalogue records', () => {
  for (const raw of [
    '{',
    '{"version":7}',
    JSON.stringify([{ variantId: 'gone', quantity: 2 }]),
    JSON.stringify([{ ...refs[0], quantity: 100 }]),
  ])
    expect(reconcile(raw, products).warnings.length).toBeGreaterThan(0);
  const changed = reconcile(
    JSON.stringify([{ ...refs[0], pricePaise: 1 }]),
    products,
  );
  expect(changed.warnings.length).toBe(1);
  expect(changed.lines[0].pricePaise).toBe(15900);
  for (const items of [
    [],
    products.map((p) => ({ ...p, variants: [] })),
    products.map((p) => ({
      ...p,
      variants: p.variants.map((v) => ({ ...v, pricePaise: null })),
    })),
  ])
    expect(reconcile(JSON.stringify(refs), items).lines).toHaveLength(0);
});
it('validates synthetic contact and address', () => {
  expect(
    guestContact.parse({ ...sample, mobile: '+91 90000-00000' }).mobile,
  ).toBe('+919000000000');
  for (const value of [
    { email: 'a' },
    { address: '' },
    { mobile: '000' },
    { pin: '123' },
    { country: 'Other' },
  ])
    expect(guestContact.safeParse({ ...sample, ...value }).success).toBe(false);
});
it('exercises synthetic quote outcomes', () => {
  expect(mockQuotes('Multiple options', 0)).toHaveLength(2);
  expect(mockQuotes('No options', 0)).toHaveLength(0);
  expect(mockQuotes('Expired', 10)[0].expires).toBeLessThan(10);
  expect(() => mockQuotes('Failure', 0)).toThrow();
  expect(mockQuotes('Standard only', 0)[0].method).toBe('Standard');
});
it.each(['Failure', 'Cancelled', 'Success'] as const)(
  'simulates payment %s',
  async (s) => expect(await mockPayment(s)).toBe(s),
);
