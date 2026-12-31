import { expect, it } from 'vitest';
import {
  seed,
  transition,
  adjust,
  validateProduct,
} from '../../apps/admin/src/repository';
it('preserves all menu prices and accepts arbitrary independent pack sizes', () => {
  const d = seed();
  expect(d.products.map((p) => p.variants.map((v) => v.pricePaise))).toEqual([
    [2500, 4900, 9500, 15900, 21500],
    [2500, 4500, 8500, 14500, 18900],
    [2900, 5900, 10500, 18900, 24900],
    [2500, 4500, 8900, 15500, 20500],
  ]);
  const p = d.products[0];
  const v = {
    id: 'test',
    pieces: 13,
    pricePaise: 77200,
    inventory: 'unknown' as const,
  };
  expect(() =>
    validateProduct({ ...p, variants: [...p.variants, v] }, d.products),
  ).not.toThrow();
  expect(() =>
    validateProduct(
      { ...p, variants: [...p.variants, { ...v, pieces: 1 }] },
      d.products,
    ),
  ).toThrow();
});
it('guards shipment transitions and stock adjustments', () => {
  const o = seed().orders[0];
  expect(() => transition(o, 'dispatched')).toThrow();
  expect(
    transition(transition(transition(o, 'preparing'), 'packed'), 'dispatched')
      .shipment,
  ).toBe('booked');
  const stock = {
    id: 'test',
    available: 1,
    reserved: 0,
    threshold: 0,
    mode: 'Unconfirmed',
    history: [],
  };
  expect(() => adjust(stock, -2, 'Test')).toThrow();
  expect(adjust(stock, 2, 'Test').available).toBe(3);
});
