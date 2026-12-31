import { z } from 'zod';
import { catalogueAvailability } from './lifecycle';
import {
  collectionCreate,
  collectionUpdate,
  id,
  page,
  paise,
  positiveInt,
  productCreate,
  publication,
  slug,
  variantCreate,
} from './catalogue-validation';

const decimal = (schema: z.ZodNumber) =>
  z
    .string()
    .regex(/^(0|[1-9]\d{0,15})$/)
    .transform(Number)
    .pipe(schema);
const limit = decimal(page.shape.limit.unwrap()).default(20);
const offset = decimal(page.shape.offset.unwrap()).default(0);
const sort = z.enum(['display', 'name', 'recent']).default('display');
const querySearch = z
  .string()
  .trim()
  .max(80)
  .regex(/^[^%_*\\]*$/)
  .optional();
export const cataloguePageQuery = z.strictObject({ limit, offset });
export const catalogueQuery = cataloguePageQuery
  .extend({
    search: querySearch,
    collectionId: id.optional(),
    categoryId: id.optional(),
    pieces: decimal(positiveInt).optional(),
    minPaise: decimal(paise).optional(),
    maxPaise: decimal(paise).optional(),
    availability: z.enum(['available', 'unavailable']).optional(),
    sort,
  })
  .refine(
    (q) =>
      q.minPaise === undefined ||
      q.maxPaise === undefined ||
      q.minPaise <= q.maxPaise,
  );
export const adminCatalogueQuery = cataloguePageQuery.extend({
  search: querySearch,
  sort,
  status: publication.optional(),
  collectionId: id.optional(),
  inventory: z.enum(['configured', 'unconfigured']).optional(),
  availability: z.enum(['available', 'unavailable']).optional(),
});
export const adminProductListQuery = adminCatalogueQuery.extend({
  searchBy: z.enum(['name', 'slug']).default('name'),
  productId: id.optional(),
  exactSlug: slug.optional(),
});
export const catalogueFacetQuery = z.strictObject({
  limit,
  afterPieces: decimal(z.number().int().min(0).max(2147483647)).default(0),
});
export const catalogueFacets = z.strictObject({
  packSizes: z.array(positiveInt),
  nextAfterPieces: positiveInt.nullable(),
});

const position = z.number().int().nonnegative().max(2147483647);
const timestamp = z.iso.datetime({ offset: true });
const name = z.string();
const text = z.string().nullable();
export const productIdentity = z.strictObject({
  id,
  name,
  slug,
  description: text,
});
export const catalogueMedia = z.strictObject({
  id,
  assetId: id,
  alt: text,
  position,
  primary: z.boolean(),
  width: positiveInt.nullable(),
  height: positiveInt.nullable(),
});
export const publicPack = z.strictObject({
  id,
  name,
  pieces: positiveInt,
  pricePaise: paise,
  currency: z.literal('INR'),
  availability: catalogueAvailability.optional(),
});
const availability = catalogueAvailability;
export const publicCatalogueProduct = productIdentity.extend({
  startingPricePaise: paise.nullable(),
  variants: z.array(publicPack),
  images: z.array(catalogueMedia),
  collectionIds: z.array(id),
  availability,
});
export const publicCatalogueCollection = productIdentity.extend({
  informational: z.boolean(),
  featured: z.boolean(),
  position,
  image: z
    .object({
      assetId: id,
      alt: z.string(),
      width: positiveInt,
      height: positiveInt,
    })
    .nullable(),
  seoTitle: text.optional(),
  seoDescription: text.optional(),
});
export const adminPack = publicPack.extend({
  pricePaise: paise.nullable(),
  sku: z.string(),
  state: z.enum(['active', 'inactive', 'archived']),
  updatedAt: timestamp,
  inventory: z.enum(['configured', 'unconfigured']),
  displayPosition: position.nullable().optional(),
  identityLocked: z.boolean().optional(),
});
export const adminCatalogueProduct = productIdentity.extend({
  status: publication,
  version: positiveInt,
  updatedAt: timestamp,
  featured: z.boolean(),
  position,
  variants: z.array(adminPack),
  images: z.array(catalogueMedia.extend({ published: z.boolean() })),
  collectionIds: z.array(id),
  availability,
  ingredients: z.array(z.string()).nullable(),
  allergens: z.array(z.string()).nullable(),
  shelfLifeDays: positiveInt.nullable(),
  storageInstructions: text,
  composition: text,
  packaging: text,
  alcoholContent: text,
  localEnabled: z.boolean().nullable(),
  nationalEnabled: z.boolean().nullable(),
});
export const adminCatalogueCollection = publicCatalogueCollection.extend({
  status: publication,
  updatedAt: timestamp,
});
export function cataloguePage<T extends z.ZodType>(item: T) {
  return z.strictObject({
    items: z.array(item),
    limit: page.shape.limit.unwrap(),
    offset: page.shape.offset.unwrap(),
    nextOffset: page.shape.offset.unwrap().nullable(),
  });
}
export const catalogueProductPage = cataloguePage(publicCatalogueProduct);
export const catalogueCollectionPage = cataloguePage(publicCatalogueCollection);
export const catalogueCategoryPage = cataloguePage(productIdentity);
const tally = z.number().int().nonnegative();
export const adminProductCounts = z.strictObject({
  total: tally,
  draft: tally,
  published: tally,
  archived: tally,
  publishedUnavailable: tally.optional(),
  missingReadiness: tally.optional(),
  activeVariants: tally.optional(),
  inactiveVariants: tally.optional(),
  draftCollections: tally.optional(),
  publishedCollections: tally.optional(),
});
export const adminProductSummaryPage = cataloguePage(
  productIdentity.omit({ description: true }).extend({
    status: publication,
    updatedAt: timestamp,
    version: positiveInt,
    variantCount: tally,
    collectionCount: tally,
    startingPricePaise: paise.nullable(),
    image: catalogueMedia.nullable(),
    availability: catalogueAvailability,
  }),
);
export const adminProductPage = cataloguePage(adminCatalogueProduct);
export const adminCollectionPage = cataloguePage(adminCatalogueCollection);
export const adminPackPage = cataloguePage(adminPack);
export const adminPackQuery = cataloguePageQuery.extend({
  sku: z.string().trim().min(1).max(64).optional(),
});
export const catalogueWritten = z.strictObject({ id });
const hasChanges = (value: object) => Object.keys(value).length > 1;

const optionalFoodText = z.string().max(5000).nullable().optional();
const optionalFoodList = z
  .array(z.string().trim().min(1).max(200))
  .max(100)
  .nullable()
  .optional();
export const catalogueProductCreate = productCreate.extend({
  ingredients: optionalFoodList,
  allergens: optionalFoodList,
  shelfLifeDays: positiveInt.nullable().optional(),
  storageInstructions: optionalFoodText,
  composition: optionalFoodText,
  packaging: optionalFoodText,
  alcoholContent: optionalFoodText,
});
export const catalogueProductUpdate = catalogueProductCreate
  .partial()
  .extend({
    version: positiveInt,
    featured: z.boolean().optional(),
    position: position.optional(),
  })
  .refine(hasChanges);
export const catalogueProductArchive = z.strictObject({ version: positiveInt });
export const catalogueVariantCreate = variantCreate
  .omit({ active: true })
  .extend({
    sku: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .regex(/^[a-zA-Z0-9][a-zA-Z0-9._/-]*$/),
    pricePaise: paise.refine((value) => value > 0).nullable(),
    displayPosition: position.nullable().optional(),
  });
export const catalogueVariantUpdate = catalogueVariantCreate
  .omit({ pieces: true })
  .partial()
  .extend({
    updatedAt: timestamp,
    active: z.literal(false).optional(),
  })
  .refine(hasChanges);
export const catalogueVariantArchive = z.strictObject({ updatedAt: timestamp });
export const catalogueCollectionCreate = collectionCreate;
export const catalogueCollectionUpdate = collectionUpdate
  .omit({ status: true })
  .extend({ updatedAt: timestamp })
  .refine(hasChanges);
export const catalogueCollectionArchive = catalogueVariantArchive;
export const catalogueMembershipSet = z.strictObject({ position });

export type CatalogueInput<Schema extends z.ZodType> = z.input<Schema>;
export type CatalogueOutput<Schema extends z.ZodType> = z.output<Schema>;

export const catalogueReferences = z.strictObject({
  ids: z
    .array(id)
    .min(1)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length),
});
export const catalogueReferenceProducts = z
  .array(publicCatalogueProduct)
  .max(20);

const stockCount = z.number().int().min(0).max(2147483647);
const stockVersion = stockCount.min(1);
const inventoryMutationBase = z.strictObject({
  reason: z.string().trim().min(1).max(240),
  operationId: id,
});
export const inventoryPoolCommand = z.discriminatedUnion('operation', [
  inventoryMutationBase.extend({
    operation: z.literal('open'),
    quantity: stockCount,
    threshold: stockCount.nullable(),
  }),
  inventoryMutationBase.extend({
    operation: z.enum(['add', 'reduce']),
    quantity: stockVersion,
    version: stockVersion,
  }),
  inventoryMutationBase.extend({
    operation: z.literal('threshold'),
    threshold: stockCount.nullable(),
    version: stockVersion,
  }),
]);
export const inventoryPoolBalance = z.strictObject({
  product_id: id,
  on_hand: stockCount,
  low_stock_threshold: stockCount.nullable(),
  version: stockVersion,
  updated_at: timestamp,
});
export const inventoryCataloguePage = cataloguePage(
  adminProductSummaryPage.shape.items.element.extend({
    looseStock: inventoryPoolBalance.nullable(),
  }),
);
export const inventoryPoolDetail = z.strictObject({
  balance: inventoryPoolBalance.nullable(),
  product: z.object({ name: z.string(), status: publication }),
  variants: z.array(
    z.strictObject({ id, name: z.string(), piece_count: stockVersion }),
  ),
  movements: z.array(
    z.strictObject({
      id,
      created_at: timestamp,
      pool_operation: z.enum(['open', 'add', 'reduce', 'threshold']),
      delta_on_hand: z.number().int(),
      reason: z.string(),
    }),
  ),
});
