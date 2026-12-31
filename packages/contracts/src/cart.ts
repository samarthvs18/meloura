import { z } from 'zod';
import { id, paise } from './catalogue-validation';

const quantity = z.number().int().min(1).max(99);
const base = z.strictObject({
  operationId: id,
  cartId: id.nullable(),
  version: z.number().int().min(0).max(2147483647),
});
export const cartCommand = z.discriminatedUnion('action', [
  base.extend({
    action: z.literal('add'),
    variantId: id,
    quantity,
    pricePaise: paise,
  }),
  base.extend({ action: z.literal('set'), variantId: id, quantity }),
  base.extend({ action: z.literal('remove'), variantId: id }),
  base.extend({ action: z.literal('clear') }),
  base.extend({
    action: z.literal('acknowledge'),
    review: z.string().max(2048),
  }),
  base.extend({
    action: z.literal('import'),
    items: z
      .array(z.strictObject({ variantId: id, quantity }))
      .min(1)
      .max(20)
      .refine(
        (items) =>
          new Set(items.map((item) => item.variantId)).size === items.length,
      ),
  }),
]);
export const guestCart = z
  .strictObject({
    id,
    version: z.number().int().positive(),
    expiresAt: z.iso.datetime({ offset: true }),
    currency: z.literal('INR'),
    items: z
      .array(
        z.strictObject({
          variantId: id,
          productId: id.nullable(),
          imageAssetId: id.nullable(),
          name: z.string().nullable(),
          slug: z.string().nullable(),
          quantity,
          pieces: z.number().int().positive(),
          pricePaise: paise.nullable(),
          acknowledgedPaise: paise.nullable(),
          available: z.boolean(),
        }),
      )
      .max(20),
    packCount: z.number().int().nonnegative(),
    pieceCount: z.number().int().nonnegative(),
    subtotalPaise: paise.nullable(),
    shortage: z.boolean(),
    review: z.string(),
    ready: z.boolean(),
  })
  .nullable();
export type GuestCart = z.infer<typeof guestCart>;
export type CartCommand = z.infer<typeof cartCommand>;
