import { z } from 'zod';
export const id = z.uuid();
export const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const paise = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER);
export const positiveInt = z.number().int().min(1).max(2147483647);
const name = z.string().trim().min(1).max(200);
const description = z.string().max(5000).nullable();
export const publication = z.enum(['draft', 'published', 'archived']);
export const productCreate = z.strictObject({
  name,
  slug,
  description: description.optional(),
});
export const productUpdate = productCreate.partial();
export const variantCreate = z.strictObject({
  name,
  sku: name,
  pieces: positiveInt,
  pricePaise: paise.nullable(),
  active: z.boolean().optional(),
});
export const variantUpdate = variantCreate.partial();
export const imageCreate = z.strictObject({
  bucket: name,
  path: z.string().min(1).max(1024),
  alt: z.string().max(500).nullable().optional(),
  position: z.number().int().min(0).max(2147483647).optional(),
  primary: z.boolean().optional(),
  width: positiveInt.nullable().optional(),
  height: positiveInt.nullable().optional(),
  published: z.boolean().optional(),
});
export const imageUpdate = imageCreate
  .pick({
    alt: true,
    position: true,
    width: true,
    height: true,
    published: true,
  })
  .partial();
export const collectionCreate = z.strictObject({
  name,
  slug,
  description: description.optional(),
  informational: z.boolean().optional(),
});
export const collectionUpdate = collectionCreate.partial().extend({
  status: publication.optional(),
  featured: z.boolean().optional(),
  position: z.number().int().min(0).max(2147483647).optional(),
});
export const membership = z.strictObject({
  collectionId: id,
  productId: id,
  position: z.number().int().nonnegative().max(2147483647).default(0),
});
export const page = z.strictObject({
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).max(10000).default(0),
});
export const discovery = page
  .extend({
    search: z.string().trim().max(80).optional(),
    categoryId: id.optional(),
    collectionId: id.optional(),
    pieces: positiveInt.optional(),
    minPaise: paise.optional(),
    maxPaise: paise.optional(),
    status: publication.optional(),
    sort: z.enum(['display', 'name', 'recent']).default('display'),
  })
  .refine(
    (x) =>
      x.minPaise === undefined ||
      x.maxPaise === undefined ||
      x.minPaise <= x.maxPaise,
    { path: ['maxPaise'] },
  );
export const inventoryAdjustment = z.strictObject({
  variantId: id,
  delta: z
    .number()
    .int()
    .min(-2147483647)
    .max(2147483647)
    .refine((n) => n !== 0),
  reason: z.string().trim().min(1).max(500),
  operationId: id,
});
export const publicProductResponse = z.strictObject({
  id,
  name,
  slug,
  description,
  startingPricePaise: paise.nullable(),
});
const text = z.string().max(4000);
const path = z
  .string()
  .regex(/^\/(?![/\\])/)
  .max(500);
const imageReference = z.strictObject({
  bucket: name,
  path: z.string().min(1).max(1024),
  alt: z.string().max(500),
});
const hero = z.strictObject({
  heading: name,
  tagline: text,
  cta: z.strictObject({ label: name, path }).optional(),
  image: imageReference.optional(),
});
const editorial = z.strictObject({
  heading: name,
  text,
  image: imageReference.optional(),
});
const links = z.strictObject({
  links: z.array(z.strictObject({ label: name, path })).max(20),
});
const ids = z.strictObject({ ids: z.array(id).max(100) });
export const sectionPayloads = {
  hero,
  featured_products: ids,
  featured_collection: ids,
  story: editorial,
  announcement: editorial,
  gifting: editorial,
  footer: links,
  social: z.strictObject({
    instagram: z.url().refine((v) => {
      const u = new URL(v);
      return (
        u.protocol === 'https:' &&
        ['instagram.com', 'www.instagram.com'].includes(u.hostname)
      );
    }),
  }),
};
export const sectionKind = z.enum([
  'hero',
  'featured_products',
  'featured_collection',
  'story',
  'announcement',
  'gifting',
  'footer',
  'social',
]);
