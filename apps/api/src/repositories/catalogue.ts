import type { DataClient } from '@meloura/database/public';
import type { Tables } from '@meloura/database';
import {
  collectionCreate,
  collectionUpdate,
  discovery,
  id,
  imageCreate,
  imageUpdate,
  membership,
  page,
  positiveInt,
  productCreate,
  productUpdate,
  publication,
  slug,
  variantCreate,
  variantUpdate,
} from '@meloura/contracts';
import {
  input,
  queryResult,
  RepositoryError,
  required,
  safePaise,
} from './errors';
const identity = 'id,name,slug,description';
const adminFields =
  'id,name,slug,description,status,version,sort_order,featured,updated_at';
const variantFields =
  'id,product_id,name,sku,piece_count,price_paise,active,archived_at';
const imageFields =
  'id,product_id,variant_id,bucket,object_path,alt_text,sort_order,is_primary,width,height,published';
const publicCollectionFields =
  'id,name,slug,description,status,sort_order,informational,featured';
const collectionFields = `${publicCollectionFields},image_bucket,image_path`;
type Filters = Parameters<typeof discovery.parse>[0];
type ProductView = Pick<
  Tables<'products'>,
  'id' | 'name' | 'slug' | 'description'
>;
function pack(
  row: Pick<
    Tables<'product_variants'>,
    'id' | 'name' | 'piece_count' | 'price_paise'
  >,
) {
  return {
    id: row.id,
    name: row.name,
    pieces: row.piece_count,
    pricePaise: row.price_paise === null ? null : safePaise(row.price_paise),
  };
}
function publicMedia(
  row: Pick<
    Tables<'product_images'>,
    | 'id'
    | 'media_asset_id'
    | 'alt_text'
    | 'sort_order'
    | 'is_primary'
    | 'width'
    | 'height'
  >,
) {
  if (!row.media_asset_id) return [];
  return [
    {
      id: row.id,
      assetId: row.media_asset_id,
      alt: row.alt_text,
      position: row.sort_order,
      primary: row.is_primary,
      width: row.width,
      height: row.height,
    },
  ];
}
function media(
  row: Pick<
    Tables<'product_images'>,
    | 'id'
    | 'bucket'
    | 'object_path'
    | 'alt_text'
    | 'sort_order'
    | 'is_primary'
    | 'width'
    | 'height'
  >,
) {
  return {
    id: row.id,
    object: { bucket: row.bucket, path: row.object_path },
    alt: row.alt_text,
    position: row.sort_order,
    primary: row.is_primary,
    width: row.width,
    height: row.height,
  };
}
function product(row: ProductView): ProductView {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
  };
}
function admin(
  row: Pick<
    Tables<'products'>,
    | 'id'
    | 'name'
    | 'slug'
    | 'description'
    | 'status'
    | 'version'
    | 'sort_order'
    | 'featured'
    | 'updated_at'
  >,
) {
  return {
    ...product(row),
    status: input(publication, row.status),
    version: input(positiveInt, row.version),
    position: row.sort_order,
    featured: row.featured,
    updatedAt: row.updated_at,
  };
}
function collection(
  row: Pick<
    Tables<'collections'>,
    | 'id'
    | 'slug'
    | 'name'
    | 'description'
    | 'informational'
    | 'featured'
    | 'sort_order'
    | 'image_bucket'
    | 'image_path'
  >,
) {
  return {
    ...product(row),
    informational: row.informational,
    featured: row.featured,
    position: row.sort_order,
    image:
      row.image_bucket && row.image_path
        ? { bucket: row.image_bucket, path: row.image_path }
        : null,
  };
}
function constrain<T extends { ilike(column: string, value: string): T }>(
  query: T,
  search?: string,
) {
  // PostgREST treats asterisk as an alias for percent. Reject wildcard characters for literal search.
  if (search && /[%_*\\]/.test(search))
    throw new RepositoryError('invalid_input');
  return search ? query.ilike('name', '%' + search + '%') : query;
}
function buildCatalogueReads(db: DataClient) {
  return {
    async bySlug(value: string) {
      const row = queryResult<
        ProductView & {
          product_variants: Parameters<typeof pack>[0][];
          product_images: Parameters<typeof publicMedia>[0][];
        }
      >(
        await db
          .from('products')
          .select(
            'id,name,slug,description,product_variants(id,name,piece_count,price_paise),product_images(id,media_asset_id,alt_text,sort_order,is_primary,width,height)',
          )
          .eq('slug', input(slug, value))
          .eq('status', 'published')
          .eq('product_variants.active', true)
          .is('product_variants.archived_at', null)
          .not('product_variants.price_paise', 'is', null)
          .eq('product_images.published', true)
          .is('product_images.archived_at', null)
          .not('product_images.media_asset_id', 'is', null)
          .order('piece_count', { referencedTable: 'product_variants' })
          .order('sort_order', { referencedTable: 'product_images' })
          .order('id', { referencedTable: 'product_images' })
          .limit(100, { referencedTable: 'product_variants' })
          .limit(100, { referencedTable: 'product_images' })
          .maybeSingle(),
      );
      return row
        ? {
            ...product(row),
            variants: row.product_variants.map(pack),
            images: row.product_images.flatMap(publicMedia),
          }
        : null;
    },
    async listPublished(filters: Filters = {}) {
      const f = input(discovery, filters);
      if (f.status && f.status !== 'published')
        throw new RepositoryError('invalid_input');
      const filterVariant =
        f.pieces !== undefined ||
        f.minPaise !== undefined ||
        f.maxPaise !== undefined;
      let q = db
        .from('products')
        .select(
          `${identity},product_variants${filterVariant ? '!inner' : ''}(price_paise),category_products${f.categoryId ? '!inner' : ''}(),collection_products${f.collectionId ? '!inner' : ''}()`,
        )
        .eq('status', 'published')
        .eq('product_variants.active', true)
        .is('product_variants.archived_at', null)
        .not('product_variants.price_paise', 'is', null);
      if (f.categoryId) q = q.eq('category_products.category_id', f.categoryId);
      if (f.collectionId)
        q = q.eq('collection_products.collection_id', f.collectionId);
      if (f.pieces !== undefined)
        q = q.eq('product_variants.piece_count', f.pieces);
      if (f.minPaise !== undefined)
        q = q.gte('product_variants.price_paise', f.minPaise);
      if (f.maxPaise !== undefined)
        q = q.lte('product_variants.price_paise', f.maxPaise);
      const rows = required(
        queryResult(
          await constrain(q, f.search)
            .order(
              f.sort === 'name'
                ? 'name'
                : f.sort === 'recent'
                  ? 'created_at'
                  : 'sort_order',
              { ascending: f.sort !== 'recent' },
            )
            .order('id')
            .order('price_paise', { referencedTable: 'product_variants' })
            .limit(1, { referencedTable: 'product_variants' })
            .range(f.offset, f.offset + f.limit - 1),
        ),
      );
      return rows.map((r) => ({
        ...product(r),
        startingPricePaise:
          r.product_variants[0]?.price_paise == null
            ? null
            : safePaise(r.product_variants[0].price_paise),
      }));
    },
    async collectionBySlug(value: string) {
      const row = queryResult<
        Omit<Parameters<typeof collection>[0], 'image_bucket' | 'image_path'>
      >(
        await db
          .from('collections')
          .select(publicCollectionFields)
          .eq('status', 'published')
          .eq('slug', input(slug, value))
          .maybeSingle(),
      );
      return row
        ? collection({ ...row, image_bucket: null, image_path: null })
        : null;
    },
    async listCollections(filters: Parameters<typeof page.parse>[0] = {}) {
      const p = input(page, filters);
      return required(
        queryResult(
          await db
            .from('collections')
            .select(publicCollectionFields)
            .eq('status', 'published')
            .order('sort_order')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map((row) =>
        collection({ ...row, image_bucket: null, image_path: null }),
      );
    },
    async listCategories(filters: Parameters<typeof page.parse>[0] = {}) {
      const p = input(page, filters);
      return required(
        queryResult(
          await db
            .from('categories')
            .select(identity)
            .eq('status', 'published')
            .order('sort_order')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map(product);
    },
  };
}
export const catalogueReads = buildCatalogueReads;
export type CatalogueReads = ReturnType<typeof catalogueReads>;
export function catalogueAdmin(db: DataClient) {
  async function updateVersion(
    key: string,
    expectedVersion: number,
    patch: ReturnType<typeof productUpdate.parse> & {
      status?: Tables<'products'>['status'];
    },
  ) {
    const expected = input(positiveInt, expectedVersion);
    const row = queryResult(
      await db
        .from('products')
        .update({
          ...patch,
          version: expected + 1,
          updated_at: new Date().toISOString(),
        })
        .eq('id', input(id, key))
        .eq('version', expected)
        .select(adminFields)
        .maybeSingle(),
    );
    if (!row) throw new RepositoryError('conflict');
    return admin(row);
  }
  return {
    async byId(key: string) {
      const row = queryResult(
        await db
          .from('products')
          .select(adminFields)
          .eq('id', input(id, key))
          .maybeSingle(),
      );
      return row ? admin(row) : null;
    },
    async list(filters: Filters = {}) {
      const f = input(discovery, filters);
      if (
        f.categoryId ||
        f.collectionId ||
        f.pieces !== undefined ||
        f.minPaise !== undefined ||
        f.maxPaise !== undefined
      )
        throw new RepositoryError('invalid_input');
      let q = db.from('products').select(adminFields);
      if (f.status) q = q.eq('status', f.status);
      return required(
        queryResult(
          await constrain(q, f.search)
            .order(
              f.sort === 'name'
                ? 'name'
                : f.sort === 'recent'
                  ? 'created_at'
                  : 'sort_order',
              { ascending: f.sort !== 'recent' },
            )
            .order('id')
            .range(f.offset, f.offset + f.limit - 1),
        ),
      ).map(admin);
    },
    async create(value: unknown) {
      return admin(
        required(
          queryResult(
            await db
              .from('products')
              .insert(input(productCreate, value))
              .select(adminFields)
              .single(),
          ),
        ),
      );
    },
    update(key: string, version: number, value: unknown) {
      return updateVersion(key, version, input(productUpdate, value));
    },
    setPublication(key: string, version: number, status: unknown) {
      return updateVersion(key, version, {
        status: input(publication, status),
      });
    },
    async listVariants(productId: string, limit = 100, offset = 0) {
      const p = input(page, { limit, offset });
      return required(
        queryResult(
          await db
            .from('product_variants')
            .select(variantFields)
            .eq('product_id', input(id, productId))
            .order('piece_count')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map((v) => ({
        ...pack(v),
        sku: v.sku,
        active: v.active,
        archivedAt: v.archived_at,
      }));
    },
    async createVariant(productId: string, value: unknown) {
      const v = input(variantCreate, value);
      return pack(
        required(
          queryResult(
            await db
              .from('product_variants')
              .insert({
                product_id: input(id, productId),
                name: v.name,
                sku: v.sku,
                piece_count: v.pieces,
                price_paise: v.pricePaise,
                active: v.active,
              })
              .select(variantFields)
              .single(),
          ),
        ),
      );
    },
    async updateVariant(variantId: string, value: unknown) {
      const v = input(variantUpdate, value);
      return pack(
        required(
          queryResult(
            await db
              .from('product_variants')
              .update({
                name: v.name,
                sku: v.sku,
                piece_count: v.pieces,
                price_paise: v.pricePaise,
                active: v.active,
                updated_at: new Date().toISOString(),
              })
              .eq('id', input(id, variantId))
              .is('archived_at', null)
              .select(variantFields)
              .maybeSingle(),
          ),
        ),
      );
    },
    async retireVariant(key: string) {
      return pack(
        required(
          queryResult(
            await db
              .from('product_variants')
              .update({ active: false, archived_at: new Date().toISOString() })
              .eq('id', input(id, key))
              .is('archived_at', null)
              .select(variantFields)
              .maybeSingle(),
          ),
        ),
      );
    },
    async listImages(
      productId: string,
      filters: Parameters<typeof page.parse>[0] = {},
    ) {
      const p = input(page, filters);
      return required(
        queryResult(
          await db
            .from('product_images')
            .select(imageFields)
            .eq('product_id', input(id, productId))
            .order('sort_order')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map(media);
    },
    async createImage(productId: string, value: unknown) {
      const v = input(imageCreate, value);
      return media(
        required(
          queryResult(
            await db
              .from('product_images')
              .insert({
                product_id: input(id, productId),
                bucket: v.bucket,
                object_path: v.path,
                alt_text: v.alt,
                sort_order: v.position,
                is_primary: v.primary,
                width: v.width,
                height: v.height,
                published: v.published,
              })
              .select(imageFields)
              .single(),
          ),
        ),
      );
    },
    async updateImage(key: string, value: unknown) {
      const v = input(imageUpdate, value);
      return media(
        required(
          queryResult(
            await db
              .from('product_images')
              .update({
                alt_text: v.alt,
                sort_order: v.position,
                width: v.width,
                height: v.height,
                published: v.published,
                updated_at: new Date().toISOString(),
              })
              .eq('id', input(id, key))
              .select(imageFields)
              .maybeSingle(),
          ),
        ),
      );
    },
    async collectionById(key: string) {
      const r = queryResult<
        Parameters<typeof collection>[0] & Pick<Tables<'collections'>, 'status'>
      >(
        await db
          .from('collections')
          .select(collectionFields)
          .eq('id', input(id, key))
          .maybeSingle(),
      );
      return r
        ? { ...collection(r), status: input(publication, r.status) }
        : null;
    },
    async listCollections(filters: Parameters<typeof page.parse>[0] = {}) {
      const p = input(page, filters);
      return required(
        queryResult(
          await db
            .from('collections')
            .select(collectionFields)
            .order('sort_order')
            .order('id')
            .range(p.offset, p.offset + p.limit - 1),
        ),
      ).map((r) => ({
        ...collection(r),
        status: input(publication, r.status),
      }));
    },
    async createCollection(value: unknown) {
      return collection(
        required(
          queryResult(
            await db
              .from('collections')
              .insert(input(collectionCreate, value))
              .select(collectionFields)
              .single(),
          ),
        ),
      );
    },
    async updateCollection(key: string, value: unknown) {
      const v = input(collectionUpdate, value);
      return collection(
        required(
          queryResult(
            await db
              .from('collections')
              .update({
                name: v.name,
                slug: v.slug,
                description: v.description,
                informational: v.informational,
                status: v.status,
                featured: v.featured,
                sort_order: v.position,
                updated_at: new Date().toISOString(),
              })
              .eq('id', input(id, key))
              .select(collectionFields)
              .maybeSingle(),
          ),
        ),
      );
    },
    async setMembership(value: unknown) {
      const v = input(membership, value);
      queryResult(
        await db.from('collection_products').upsert({
          collection_id: v.collectionId,
          product_id: v.productId,
          sort_order: v.position,
        }),
      );
    },
    async removeMembership(collectionId: string, productId: string) {
      queryResult(
        await db
          .from('collection_products')
          .delete()
          .eq('collection_id', input(id, collectionId))
          .eq('product_id', input(id, productId)),
      );
    },
  };
}
export type CatalogueAdmin = ReturnType<typeof catalogueAdmin>;
