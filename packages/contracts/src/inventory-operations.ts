import { z } from 'zod';
import { id } from './catalogue-validation';
import { cataloguePageQuery, inventoryPoolBalance } from './catalogue-api';

export const stockReasons = [
  'production',
  'restock',
  'positive_adjustment',
  'negative_adjustment',
  'damage',
  'wastage',
  'expiry',
] as const;
const base = z.strictObject({
  operationId: id,
  version: z.number().int().min(1).max(2147483647),
  notes: z.string().trim().max(500),
});
const quantity = z.number().int().min(0).max(2147483647);
export const inventoryOperationalCommand = z.discriminatedUnion('operation', [
  base.extend({ operation: z.enum(stockReasons), quantity: quantity.min(1) }),
  base.extend({
    operation: z.literal('count'),
    quantity,
    notes: z.string().trim().min(1).max(500),
  }),
  base.extend({
    operation: z.literal('reverse'),
    movementId: id,
    notes: z.string().trim().min(1).max(500),
  }),
  base.extend({
    operation: z.literal('flag'),
    notes: z.string().trim().min(1).max(500),
  }),
]);
export const inventoryOperationalReceipt = z.strictObject({
  balance: inventoryPoolBalance,
  movementId: id.nullable(),
  countId: id.nullable(),
});
export const stockIntegrityReport = z.strictObject({
  balance: quantity,
  ledger: z.number().int(),
  version: quantity,
  movementCount: quantity,
  flagged: z.boolean(),
  consistent: z.boolean(),
});
export const movementTypes = [
  'open',
  'add',
  'reduce',
  'threshold',
  ...stockReasons,
  'count_correction',
  'reversal',
  'reservation_commit',
] as const;
export const inventoryMovementQuery = cataloguePageQuery
  .extend({
    type: z.enum(movementTypes).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    actor: id.optional(),
    sort: z.enum(['newest', 'oldest']).default('newest'),
  })
  .refine((input) => !input.from || !input.to || input.from <= input.to);
export const inventoryMovementRecord = z.strictObject({
  id,
  pool_product_id: id,
  created_at: z.string(),
  actor_id: id.nullable(),
  delta_on_hand: z.number().int(),
  pool_operation: z.enum(['open', 'add', 'reduce', 'threshold']),
  movement_type: z.enum(movementTypes).nullable(),
  reason: z.string(),
  operation_notes: z.string().nullable(),
  correlation_id: z.string().nullable(),
  corrects_movement_id: id.nullable(),
  previous: quantity,
  resulting: quantity,
});
export const inventoryMovementPage = z.strictObject({
  items: z.array(inventoryMovementRecord),
  nextOffset: z.number().int().nullable(),
});
export const bagStockDemands = z.strictObject({
  demands: z
    .array(
      z.strictObject({
        variantId: id,
        quantity: z.number().int().min(1).max(99),
      }),
    )
    .max(20),
});
export const bagStockResult = z.strictObject({ shortage: z.boolean() });

export const inventoryCountHistory = z
  .array(
    z.strictObject({
      id,
      created_at: z.string(),
      recorded: quantity,
      counted: quantity,
      balance_version: quantity,
      notes: z.string(),
      movement_id: id.nullable(),
    }),
  )
  .max(20);

export const inventoryPeriodQuery = z
  .strictObject({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to);
const movementTotal = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
export const inventoryPeriodSummary = z.strictObject({
  additions: movementTotal,
  reductions: movementTotal,
  production: movementTotal,
  damage: movementTotal,
  wastage: movementTotal,
  expiry: movementTotal,
  reversals: movementTotal,
  countDiscrepancies: movementTotal,
});
