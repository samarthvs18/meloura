import { expect, it } from 'vitest';
import {
  formatInrPaise,
  inrPriceInput,
  parseInrPrice,
} from '../../packages/contracts/src/money';
import { totals } from '../../apps/storefront/src/commerce/pricing';

it('parses and renders exact INR minor units', () => {
  for (const [text, paise] of [
    ['159', 15900],
    ['49.1', 4910],
    ['189.09', 18909],
    ['0.01', 1],
    ['90071992547409.91', Number.MAX_SAFE_INTEGER],
  ] as const) {
    expect(parseInrPrice(text)).toBe(paise);
    expect(parseInrPrice(inrPriceInput(paise))).toBe(paise);
  }
  expect(formatInrPaise(18909)).toBe('₹189.09');
  expect(formatInrPaise(4910)).toBe('₹49.10');
  expect(parseInrPrice('  ')).toBeNull();
  for (const invalid of [
    '-1',
    '0.00',
    '1.234',
    '1e3',
    '1,234',
    'price',
    '.90',
    '90071992547409.92',
  ])
    expect(() => parseInrPrice(invalid)).toThrow();
});

it('counts pack quantities and chocolates independently of pack prices', () => {
  const lines = [
    { pieces: 6, quantity: 1, pricePaise: 15900 },
    { pieces: 2, quantity: 2, pricePaise: 4500 },
    { pieces: 8, quantity: 1, pricePaise: 24900 },
  ].map((line, i) => ({
    ...line,
    productId: String(i),
    variantId: String(i),
    name: String(i),
  }));
  expect(totals(lines)).toEqual({
    packs: 4,
    pieces: 18,
    merchandise: 49800,
    payable: 49800,
  });
});

it('rejects combined prices above the supported integer range', () => {
  const line = {
    pieces: 1,
    quantity: 1,
    pricePaise: Number.MAX_SAFE_INTEGER,
    productId: 'test',
    variantId: 'one',
    name: 'Fixture',
  };
  expect(
    totals([line, { ...line, variantId: 'two', pricePaise: 1 }]),
  ).toMatchObject({ merchandise: null, payable: null });
  expect(totals([line], 1)).toMatchObject({
    merchandise: Number.MAX_SAFE_INTEGER,
    payable: null,
  });
});
