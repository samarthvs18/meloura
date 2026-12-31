import { z } from 'zod';
import { cataloguePageQuery } from './catalogue-api';
import { id } from './catalogue-validation';

const time = z.iso.datetime({ offset: true });
const quantity = z.number().int().nonnegative();
const status = z.enum(['active', 'committed', 'released', 'expired']);
export const reservationListQuery = cataloguePageQuery
  .extend({
    status: status.optional(),
    reservation: id.optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    expiresBefore: time.optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to);
export const reservationSummary = z.strictObject({
  id,
  status,
  created_at: time,
  expires_at: time,
  updated_at: time,
  reconciliation_required: z.boolean(),
});
export const reservationPage = z.strictObject({
  items: z.array(reservationSummary),
  nextOffset: quantity.nullable(),
  heldPieces: quantity,
  availablePieces: quantity,
});
export const reservationDetail = reservationSummary.extend({
  lines: z.array(
    z.strictObject({
      product_id: id,
      variant_id: id,
      product_name: z.string(),
      pack_pieces: quantity,
      pack_quantity: quantity,
      unit_paise: quantity,
      subtotal_paise: quantity,
      currency: z.literal('INR'),
    }),
  ),
  allocations: z.array(
    z.strictObject({ pool_product_id: id, pieces: quantity }),
  ),
  events: z.array(
    z.strictObject({
      operation: z.enum(['create', 'release', 'expire', 'commit', 'flag']),
      reason: z.string(),
      created_at: time,
    }),
  ),
});
