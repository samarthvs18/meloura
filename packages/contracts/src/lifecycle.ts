import { z } from 'zod';
import { id, positiveInt, publication } from './catalogue-validation';
export const catalogueAvailability = z.enum([
  'available',
  'unavailable',
  'paused',
  'out_of_stock',
]);
export const lifecycleKind = z.enum([
  'products',
  'variants',
  'collections',
  'categories',
]);
export const lifecycleOperation = z.enum([
  'publish',
  'unpublish',
  'restore',
  'suspend',
  'resume',
  'activate',
  'deactivate',
  'configure',
  'channels',
]);
export const lifecycleInput = z.strictObject({
  operation: lifecycleOperation,
  version: positiveInt.optional(),
  updatedAt: z.iso.datetime({ offset: true }).optional(),
  confirmed: z.literal(true).optional(),
  localEnabled: z.boolean().optional(),
  nationalEnabled: z.boolean().optional(),
  fulfilment: z.enum(['ready_stock', 'made_to_order']).nullable().optional(),
  netWeight: positiveInt.nullable().optional(),
  packagedWeight: positiveInt.nullable().optional(),
  width: positiveInt.nullable().optional(),
  height: positiveInt.nullable().optional(),
  length: positiveInt.nullable().optional(),
  prepMinutes: z.number().int().min(0).max(2147483647).nullable().optional(),
});
export const lifecycleReadiness = z.object({
  status: publication,
  updatedAt: z.iso.datetime({ offset: true }),
  version: positiveInt.nullable(),
  suspended: z.boolean(),
  blockers: z.array(z.string()),
  warnings: z.array(z.string()),
});
export const variantLifecycle = z.strictObject({
  active: z.boolean(),
  suspended: z.boolean(),
  updatedAt: z.iso.datetime({ offset: true }),
  fulfilment: z.enum(['ready_stock', 'made_to_order']).nullable(),
  netWeight: positiveInt.nullable(),
  packagedWeight: positiveInt.nullable(),
  width: positiveInt.nullable(),
  height: positiveInt.nullable(),
  length: positiveInt.nullable(),
  prepMinutes: z.number().nullable(),
});
export const lifecycleSaved = z.object({ id });
export const lifecycleHistory = z.array(
  z.object({
    action: z.string(),
    createdAt: z.iso.datetime({ offset: true }),
    actorId: id.nullable(),
    requestId: z.string().nullable(),
  }),
);
export const lifecycleBulkInput = z.strictObject({
  operation: z.enum(['unpublish', 'suspend']),
  items: z
    .array(z.object({ id, version: positiveInt }))
    .min(1)
    .max(20)
    .refine(
      (values) =>
        new Set(values.map((value) => value.id)).size === values.length,
    ),
});
export const lifecycleBulkResult = z.array(
  z.object({ id, ok: z.boolean(), code: z.string().optional() }),
);
