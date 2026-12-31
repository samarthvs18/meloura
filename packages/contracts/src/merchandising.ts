import { z } from 'zod';
import { id, slug, publication } from './catalogue-validation';
import { cataloguePage, cataloguePageQuery } from './catalogue-api';

export const merchKind = z.enum(['categories', 'collections']);
const position = z.number().int().min(0).max(2147483647);
const timestamp = z.iso.datetime({ offset: true });
const merchSlug = slug.refine(
  (value) =>
    !['new', 'edit', 'admin', 'api', 'preview', 'archive'].includes(value),
);
const queryText = z
  .string()
  .trim()
  .max(80)
  .regex(/^[^%_*\\]*$/)
  .optional();
export const merchQuery = cataloguePageQuery.extend({
  q: queryText,
  status: publication.optional(),
  sort: z.enum(['display', 'name', 'updated']).optional(),
  productId: id.optional(),
  assigned: z.literal('1').optional(),
});
export const merchGroup = z.strictObject({
  id,
  name: z.string(),
  slug,
  status: publication,
  description: z.string().nullable(),
  updatedAt: timestamp,
  position: z.number().int(),
  productCount: z.number().int().nonnegative(),
  informational: z.boolean(),
  featured: z.boolean(),
  membershipPosition: z.number().int().nullable(),
  seoTitle: z.string().nullable(),
  seoDescription: z.string().nullable(),
});
export const merchPage = cataloguePage(merchGroup);
const common = z.strictObject({
  name: z.string().trim().min(1).max(200),
  slug: merchSlug,
  description: z.string().max(5000).nullable().optional(),
  position: position.optional(),
});
export const categoryCreate = common;
export const categoryUpdate = common.partial().extend({ updatedAt: timestamp });
export const merchCollectionCreate = common.extend({
  featured: z.boolean().optional(),
  informational: z.boolean().optional(),
  seoTitle: z.string().trim().max(120).nullable().optional(),
  seoDescription: z.string().trim().max(320).nullable().optional(),
});
export const merchCollectionUpdate = merchCollectionCreate
  .partial()
  .extend({ updatedAt: timestamp });
export const merchMembership = z.strictObject({
  updatedAt: timestamp,
  position,
});
export const merchUnlink = z.strictObject({ updatedAt: timestamp });
export const merchProduct = z.strictObject({
  id,
  name: z.string(),
  slug,
  status: publication,
  position: z.number().int(),
});
export const merchProductPage = cataloguePage(merchProduct);

export const coverAsset = z.strictObject({
  id,
  width: z.number().int(),
  height: z.number().int(),
  bytes: z.number().int(),
  state: z.enum(['draft', 'published']),
  alt: z.string().nullable(),
});
export const coverGallery = z.strictObject({
  updatedAt: timestamp,
  items: z.array(coverAsset),
});
export const coverTimestamp = timestamp;
export const coverAction = z.discriminatedUnion('operation', [
  z.strictObject({
    operation: z.literal('alt'),
    assetId: id,
    updatedAt: timestamp,
    alt: z.string().trim().max(500).nullable(),
  }),
  z.strictObject({
    operation: z.literal('publish'),
    assetId: id,
    updatedAt: timestamp,
  }),
  z.strictObject({
    operation: z.literal('archive'),
    assetId: id,
    updatedAt: timestamp,
  }),
]);

export const merchBatch = z.strictObject({
  updatedAt: timestamp,
  productIds: z
    .array(id)
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length),
});
