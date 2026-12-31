import { z } from 'zod';
import { id, paise } from './catalogue-validation';
import {
  checkoutAddress,
  checkoutContact,
  checkoutQuote,
} from './checkout-session';

const stamp = z.iso.datetime({ offset: true });
const version = z.number().int().positive().max(2147483647);
export const orderStatus = z.enum([
  'draft',
  'cancelled',
  'expired',
  'exception',
]);
export const orderCancel = z.strictObject({
  orderId: id,
  version,
  operationId: id,
});
export const orderCommand = z.discriminatedUnion('action', [
  z.strictObject({
    action: z.literal('create'),
    checkoutId: id,
    version,
    operationId: id,
  }),
  orderCancel.extend({ action: z.literal('cancel') }),
]);
export const localOrder = z.strictObject({
  id,
  reference: z.string(),
  status: orderStatus,
  version,
  createdAt: stamp,
  expiresAt: stamp,
  subtotalPaise: paise,
  payablePaise: z.null(),
  simulated: z.literal(true),
  paymentStatus: z.literal('unpaid'),
  fulfilmentStatus: z.literal('not_ready'),
  reservation: z.strictObject({
    id,
    status: z.string(),
    expiresAt: stamp,
    reconciliationRequired: z.boolean(),
  }),
  delivery: checkoutQuote.extend({
    mode: z.literal('simulation'),
    currency: z.literal('INR'),
  }),
  contact: checkoutContact.nullable(),
  address: checkoutAddress.nullable(),
  items: z.array(
    z.strictObject({
      name: z.string(),
      pack: z.string(),
      pieces: version,
      quantity: version,
      unitPaise: paise,
      subtotalPaise: paise,
    }),
  ),
  history: z.array(z.strictObject({ status: orderStatus, at: stamp })),
});
export const localOrderPage = z.array(
  z.strictObject({
    id,
    public_ref: z.string(),
    status: orderStatus,
    version,
    created_at: stamp,
    subtotal_paise: paise,
    delivery_method: z.enum(['local', 'domestic']),
  }),
);
export type LocalOrder = z.infer<typeof localOrder>;
export type OrderCommand = z.infer<typeof orderCommand>;
export const orderFilters = z.strictObject({
  reference: z
    .string()
    .regex(/^[A-Za-z0-9-]{1,48}$/)
    .optional(),
  status: orderStatus.optional(),
  delivery: z.enum(['local', 'domestic']).optional(),
  direction: z.enum(['newest', 'oldest']).default('newest'),
  offset: z.coerce.number().int().min(0).max(10000).default(0),
});

export const localOrderCounts = z.strictObject({
  draft: z.number().int().nonnegative(),
  cancelled: z.number().int().nonnegative(),
  expired: z.number().int().nonnegative(),
  exception: z.number().int().nonnegative(),
});
