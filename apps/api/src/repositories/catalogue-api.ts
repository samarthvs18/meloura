import type { Tables } from '@meloura/database';
import type { DataClient } from '@meloura/database/public';
import type {
  adminCatalogueQuery,
  adminProductListQuery,
  catalogueQuery,
  catalogueAvailability,
} from '@meloura/contracts';
import { catalogueReads } from './catalogue';
import { queryResult, required, safePaise } from './errors';

type PublicQuery = ReturnType<typeof catalogueQuery.parse>;
type AdminQuery = ReturnType<typeof adminCatalogueQuery.parse>;
type Page = { limit: number; offset: number };
const identity = 'id,name,slug,description';
const mediaFields =
  'id,media_asset_id,alt_text,sort_order,is_primary,width,height';
const publicRelations = `variants:product_variants(id,name,piece_count,price_paise),images:product_images(${mediaFields}),members:collection_products(collection_id)`;
const inventoryRelation =
  'balances:inventory(variant_id),capacity:production_capacity(variant_id)';
const adminVariantFields = `id,name,sku,piece_count,price_paise,active,archived_at,updated_at,fulfilment_type,${inventoryRelation}`;
type Identity = Pick<
  Tables<'products'>,
  'id' | 'name' | 'slug' | 'description'
>;
type Pack = Pick<
  Tables<'product_variants'>,
  'id' | 'name' | 'piece_count' | 'price_paise'
>;
type Image = Pick<
  Tables<'product_images'>,
  | 'id'
  | 'media_asset_id'
  | 'alt_text'
  | 'sort_order'
  | 'is_primary'
  | 'width'
  | 'height'
>;
type PublicRow = Identity & {
  variants: Pack[];
  images: Image[];
  members: { collection_id: string }[];
  prices?: { price_paise: number | null }[];
};
type InventoryRef = { variant_id: string };
type AdminPack = Pack &
  Pick<
    Tables<'product_variants'>,
    'sku' | 'active' | 'archived_at' | 'updated_at' | 'fulfilment_type'
  > & {
    display_position?: number | null;
    identity_locked?: boolean;
    balances: InventoryRef | null;
    capacity: InventoryRef[];
  };
type AdminRow = Identity &
  Pick<
    Tables<'products'>,
    | 'status'
    | 'version'
    | 'updated_at'
    | 'featured'
    | 'sort_order'
    | 'ingredients'
    | 'allergens'
    | 'shelf_life_days'
    | 'storage_instructions'
    | 'composition'
    | 'packaging'
    | 'alcohol_content'
    | 'local_enabled'
    | 'national_enabled'
  > & {
    variants: AdminPack[];
    loose?: { product_id: string } | null;
    images: (Image & { published: boolean })[];
    members: { collection_id: string }[];
  };

function media(row: Image) {
  return row.media_asset_id
    ? [
        {
          id: row.id,
          assetId: row.media_asset_id,
          alt: row.alt_text,
          position: row.sort_order,
          primary: row.is_primary,
          width: row.width,
          height: row.height,
        },
      ]
    : [];
}
function pack(row: Pack) {
  return {
    id: row.id,
    name: row.name,
    pieces: row.piece_count,
    pricePaise: row.price_paise === null ? null : safePaise(row.price_paise),
    currency: 'INR' as const,
  };
}
function product(row: Identity) {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
  };
}
type Availability = ReturnType<typeof catalogueAvailability.parse>;
function publicProduct(
  row: PublicRow,
  states = new Map<string, Availability>(),
) {
  const variants = row.variants.map((item) => ({
    ...pack(item),
    ...(states.has(item.id) ? { availability: states.get(item.id) } : {}),
  }));
  const available = variants.some((item) => item.availability === 'available');
  const paused = variants.some((item) => item.availability === 'paused');
  const out = variants.some((item) => item.availability === 'out_of_stock');
  return {
    ...product(row),
    startingPricePaise:
      row.prices?.[0]?.price_paise == null
        ? null
        : safePaise(row.prices[0].price_paise),
    variants,
    images: row.images.flatMap(media),
    collectionIds: row.members.map((item) => item.collection_id),
    availability: available
      ? ('available' as const)
      : paused
        ? ('paused' as const)
        : out
          ? ('out_of_stock' as const)
          : ('unavailable' as const),
  };
}
function adminPack(row: AdminPack, loose = false) {
  return {
    ...pack(row),
    sku: row.sku,
    state: row.archived_at ? 'archived' : row.active ? 'active' : 'inactive',
    updatedAt: row.updated_at,
    displayPosition: row.display_position ?? null,
    identityLocked: row.identity_locked ?? true,
    inventory:
      (row.fulfilment_type === 'ready_stock' && (row.balances || loose)) ||
      (row.fulfilment_type === 'made_to_order' && row.capacity.length)
        ? 'configured'
        : 'unconfigured',
  };
}
function adminProduct(row: AdminRow) {
  return {
    ...product(row),
    status: row.status,
    version: row.version,
    updatedAt: row.updated_at,
    featured: row.featured,
    position: row.sort_order,
    variants: row.variants.map((variant) => adminPack(variant, !!row.loose)),
    images: row.images.flatMap((image) =>
      media(image).map((item) => ({ ...item, published: image.published })),
    ),
    collectionIds: row.members.map((item) => item.collection_id),
    availability: 'unavailable' as const,
    ingredients: row.ingredients,
    allergens: row.allergens,
    shelfLifeDays: row.shelf_life_days,
    storageInstructions: row.storage_instructions,
    composition: row.composition,
    packaging: row.packaging,
    alcoholContent: row.alcohol_content,
    localEnabled: row.local_enabled,
    nationalEnabled: row.national_enabled,
  };
}
function publicQuery(
  db: DataClient,
  filters: Partial<PublicQuery> = {},
  ordered = false,
) {
  const requirePrice =
    filters.pieces !== undefined ||
    filters.minPaise !== undefined ||
    filters.maxPaise !== undefined;
  let query = db
    .from('products')
    .select(
      `${identity},${publicRelations},prices:product_variants${requirePrice ? '!inner' : ''}(price_paise)${filters.categoryId ? ',category_filter:category_products!inner(category_id)' : ''}${filters.collectionId ? ',collection_filter:collection_products!inner(collection_id)' : ''}`,
    )
    .eq('status', 'published')
    .eq('variants.active', true)
    .is('variants.archived_at', null)
    .not('variants.price_paise', 'is', null)
    .eq('prices.active', true)
    .is('prices.archived_at', null)
    .not('prices.price_paise', 'is', null)
    .eq('images.published', true)
    .is('images.archived_at', null)
    .not('images.media_asset_id', 'is', null);
  if (filters.pieces !== undefined)
    query = query.eq('prices.piece_count', filters.pieces);
  if (filters.minPaise !== undefined)
    query = query.gte('prices.price_paise', filters.minPaise);
  if (filters.maxPaise !== undefined)
    query = query.lte('prices.price_paise', filters.maxPaise);
  if (filters.categoryId)
    query = query.eq('category_filter.category_id', filters.categoryId);
  if (filters.collectionId)
    query = query.eq('collection_filter.collection_id', filters.collectionId);
  if (filters.search) query = query.ilike('name', '%' + filters.search + '%');
  if (ordered)
    query = query.order('display_position', {
      referencedTable: 'variants',
      nullsFirst: false,
    });
  return query
    .order('price_paise', { referencedTable: 'prices' })
    .limit(1, { referencedTable: 'prices' })
    .order('piece_count', { referencedTable: 'variants' })
    .limit(100, { referencedTable: 'variants' })
    .order('sort_order', { referencedTable: 'images' })
    .order('id', { referencedTable: 'images' })
    .limit(100, { referencedTable: 'images' })
    .order('collection_id', { referencedTable: 'members' })
    .limit(100, { referencedTable: 'members' });
}
function adminQuery(
  db: DataClient,
  filters: Partial<AdminQuery> = {},
  ordered = false,
  looseStock = false,
) {
  const inventoryFilter = filters.inventory
    ? ',stock_filter:product_variants(stock:inventory!inner(variant_id))'
    : '';
  const capacityFilter = filters.inventory
    ? ',capacity_filter:product_variants(slots:production_capacity!inner(variant_id))'
    : '';
  let query = db
    .from('products')
    .select(
      `${identity},status,version,updated_at,featured,sort_order,ingredients,allergens,shelf_life_days,storage_instructions,composition,packaging,alcohol_content,local_enabled,national_enabled,variants:product_variants(${adminVariantFields}${ordered ? ',display_position,identity_locked' : ''}),images:product_images(${mediaFields},published),members:collection_products(collection_id)${filters.collectionId ? ',collection_filter:collection_products!inner(collection_id)' : ''}${inventoryFilter}${capacityFilter}${looseStock ? ',loose:inventory_pools(product_id)' : ''}`,
    )
    .is('images.archived_at', null)
    .is('variants.archived_at', null);
  if (filters.collectionId)
    query = query.eq('collection_filter.collection_id', filters.collectionId);
  if (filters.search) query = query.ilike('name', '%' + filters.search + '%');
  if (filters.status) query = query.eq('status', filters.status);
  if (filters.inventory) {
    query = query
      .eq('stock_filter.fulfilment_type', 'ready_stock')
      .eq('capacity_filter.fulfilment_type', 'made_to_order')
      .is('stock_filter.archived_at', null)
      .is('capacity_filter.archived_at', null);
    query =
      filters.inventory === 'configured'
        ? query.or(
            'stock_filter.not.is.null,capacity_filter.not.is.null' +
              (looseStock ? ',loose.not.is.null' : ''),
          )
        : query.is('stock_filter', null).is('capacity_filter', null);
    if (looseStock && filters.inventory === 'unconfigured')
      query = query.is('loose', null);
  }
  if (ordered)
    query = query.order('display_position', {
      referencedTable: 'variants',
      nullsFirst: false,
    });
  return query
    .order('piece_count', { referencedTable: 'variants' })
    .order('id', { referencedTable: 'variants' })
    .limit(100, { referencedTable: 'variants' })
    .limit(1, { referencedTable: 'variants.capacity' })
    .order('sort_order', { referencedTable: 'images' })
    .order('id', { referencedTable: 'images' })
    .limit(100, { referencedTable: 'images' })
    .order('collection_id', { referencedTable: 'members' })
    .limit(100, { referencedTable: 'members' });
}
export function publicCatalogue(
  db: DataClient,
  ordered = false,
  merch = false,
  lifecycle = false,
) {
  const reads = catalogueReads(db);
  const collectionFields =
    'id,name,slug,description,informational,featured,sort_order,seo_title,seo_description,collection_cover_assets(id,width,height,alt)';
  function withCover(row: {
    id: string;
    name: string;
    slug: string;
    description: string | null;
    informational: boolean;
    featured: boolean;
    sort_order: number;
    seo_title: string | null;
    seo_description: string | null;
    collection_cover_assets: {
      id: string;
      width: number;
      height: number;
      alt: string | null;
    }[];
  }) {
    const cover = row.collection_cover_assets[0];
    return {
      ...product(row),
      informational: row.informational,
      featured: row.featured,
      position: row.sort_order,
      seoTitle: row.seo_title,
      seoDescription: row.seo_description,
      image: cover?.alt
        ? {
            assetId: cover.id,
            width: cover.width,
            height: cover.height,
            alt: cover.alt,
          }
        : null,
    };
  }
  async function project(rows: PublicRow[]) {
    if (!lifecycle || !rows.length)
      return rows.map((row) => publicProduct(row));
    const states = required(
      queryResult(
        await db.rpc('catalogue_public_availability', {
          product_ids: rows.map(({ id }) => id),
        }),
      ),
    );
    const safe = new Map(
      states.map(({ variant_id, state }) => [
        variant_id,
        state as Availability,
      ]),
    );
    return rows.map((row) => publicProduct(row, safe));
  }
  async function hydrate(ids: string[], filters: PublicQuery) {
    if (!ids.length) return [];
    const rows = required(
      queryResult(
        await publicQuery(db, filters, ordered)
          .in('id', ids)
          .overrideTypes<PublicRow[], { merge: false }>(),
      ),
    );
    const byId = new Map((await project(rows)).map((row) => [row.id, row]));
    return ids.flatMap((id) => {
      const row = byId.get(id);
      return row ? [row] : [];
    });
  }
  return {
    async products(filters: PublicQuery, featured = false) {
      if (lifecycle && filters.availability) {
        const links = required(
          queryResult(
            await db.rpc('catalogue_available_ids', {
              required_state: filters.availability,
              collection_key: filters.collectionId,
              category_key: filters.categoryId,
              term: filters.search,
              pack_size: filters.pieces,
              min_price: filters.minPaise,
              max_price: filters.maxPaise,
              sort_mode: filters.sort,
              featured_only: featured,
              skip_count: filters.offset,
              take_count: filters.limit,
            }),
          ),
        );
        return hydrate(
          links.map(({ product_id }) => product_id),
          filters,
        );
      }
      if (filters.availability === 'available') return [];
      if (
        merch &&
        !featured &&
        filters.collectionId &&
        filters.sort === 'display'
      ) {
        const links = required(
          queryResult(
            await db.rpc('catalogue_collection_display_ids', {
              group_id: filters.collectionId,
              category_key: filters.categoryId,
              term: filters.search,
              pack_size: filters.pieces,
              min_price: filters.minPaise,
              max_price: filters.maxPaise,
              skip_count: filters.offset,
              take_count: filters.limit,
            }),
          ),
        );
        return hydrate(
          links.map(({ product_id }) => product_id),
          filters,
        );
      }
      let query = publicQuery(db, filters, ordered);
      if (featured) query = query.eq('featured', true).order('sort_order');
      else
        query = query.order(
          filters.sort === 'name'
            ? 'name'
            : filters.sort === 'recent'
              ? 'created_at'
              : 'sort_order',
          { ascending: filters.sort !== 'recent' },
        );
      const rows = required(
        queryResult(
          await query
            .order('id')
            .range(filters.offset, filters.offset + filters.limit - 1)
            .overrideTypes<PublicRow[], { merge: false }>(),
        ),
      );
      return project(rows);
    },
    async references(ids: string[]) {
      const rows = required(
        queryResult(
          await publicQuery(db, {}, ordered)
            .in('id', ids)
            .order('id')
            .limit(ids.length)
            .overrideTypes<PublicRow[], { merge: false }>(),
        ),
      );
      return project(rows);
    },
    async product(slug: string) {
      const row = required(
        queryResult(
          await publicQuery(db, {}, ordered)
            .eq('slug', slug)
            .maybeSingle()
            .overrideTypes<PublicRow, { merge: false }>(),
        ),
      );
      return required((await project([row]))[0] ?? null);
    },
    async collections(page: Page) {
      if (!merch)
        return (await reads.listCollections(page)).map((row) => ({
          ...row,
          image: null,
        }));
      return required(
        queryResult(
          await db
            .from('collections')
            .select(collectionFields)
            .eq('status', 'published')
            .order('sort_order')
            .order('id')
            .range(page.offset, page.offset + page.limit - 1),
        ),
      ).map(withCover);
    },
    categories: reads.listCategories,
    async collection(slug: string) {
      if (!merch)
        return { ...required(await reads.collectionBySlug(slug)), image: null };
      return withCover(
        required(
          queryResult(
            await db
              .from('collections')
              .select(collectionFields)
              .eq('status', 'published')
              .eq('slug', slug)
              .maybeSingle(),
          ),
        ),
      );
    },
    async facets(afterPieces: number, limit: number) {
      const rows = required(
        queryResult(
          await db.rpc('catalogue_pack_sizes', {
            after_pieces: afterPieces,
            page_size: limit,
          }),
        ),
      );
      const packSizes = rows.map((row) => row.pieces);
      return {
        packSizes,
        nextAfterPieces:
          packSizes.length === limit ? (packSizes.at(-1) ?? null) : null,
      };
    },
  };
}
export function protectedCatalogue(
  db: DataClient,
  ordered = false,
  lifecycle = false,
  looseStock = false,
) {
  const fields = `${identity},status,updated_at,featured,informational,sort_order`;
  function adminCollection(
    row: Pick<
      Tables<'collections'>,
      | 'id'
      | 'name'
      | 'slug'
      | 'description'
      | 'status'
      | 'updated_at'
      | 'featured'
      | 'informational'
      | 'sort_order'
    >,
  ) {
    return {
      ...product(row),
      status: row.status,
      updatedAt: row.updated_at,
      featured: row.featured,
      informational: row.informational,
      position: row.sort_order,
      image: null,
    };
  }
  return {
    async counts() {
      const [draft, published, archived] = await Promise.all(
        (['draft', 'published', 'archived'] as const).map(async (status) => {
          const result = await db
            .from('products')
            .select('id', { head: true, count: 'exact' })
            .eq('status', status);
          if (result.error) queryResult(result);
          return required(result.count);
        }),
      );
      const lifecycleCounts = lifecycle
        ? queryResult(await db.rpc('catalogue_lifecycle_counts'))
        : {};
      return {
        ...(lifecycleCounts && typeof lifecycleCounts === 'object'
          ? lifecycleCounts
          : {}),
        total: draft + published + archived,
        draft,
        published,
        archived,
      };
    },
    async summaries(
      filters: ReturnType<typeof adminProductListQuery.parse>,
      inventoryList = false,
    ) {
      if (!lifecycle && filters.availability === 'available') return [];
      const inventory = filters.inventory
        ? ',stock:product_variants(balance:inventory!inner(variant_id)),made:product_variants(capacity:production_capacity!inner(variant_id))'
        : '';
      const loose = inventoryList
        ? ',loose:inventory_pools(product_id,on_hand,low_stock_threshold,version,updated_at)'
        : looseStock && filters.inventory
          ? ',loose:inventory_pools(product_id)'
          : '';
      let q = db
        .from('products')
        .select(
          `id,name,slug,status,version,updated_at,${lifecycle ? 'catalogue_is_available,' : ''}packs:product_variants(count),prices:product_variants(price_paise),members:collection_products(count),images:product_images(${mediaFields})${filters.collectionId ? ',member_filter:collection_products!inner(collection_id)' : ''}${inventory}${loose}`,
        )
        .is('packs.archived_at', null)
        .is('prices.archived_at', null)
        .eq('prices.active', true)
        .not('prices.price_paise', 'is', null)
        .is('images.archived_at', null)
        .not('images.media_asset_id', 'is', null);
      if (lifecycle && filters.availability)
        q = q.filter(
          'catalogue_is_available',
          'eq',
          String(filters.availability === 'available'),
        );
      if (filters.status) q = q.eq('status', filters.status);
      if (filters.productId) q = q.eq('id', filters.productId);
      if (filters.exactSlug) q = q.eq('slug', filters.exactSlug);
      if (filters.search)
        q = q.ilike(filters.searchBy, '%' + filters.search + '%');
      if (filters.collectionId)
        q = q.eq('member_filter.collection_id', filters.collectionId);
      if (filters.inventory) {
        q = q
          .eq('stock.fulfilment_type', 'ready_stock')
          .eq('made.fulfilment_type', 'made_to_order')
          .is('stock.archived_at', null)
          .is('made.archived_at', null)
          .limit(1, { referencedTable: 'stock' })
          .limit(1, { referencedTable: 'made' });
        q =
          filters.inventory === 'configured'
            ? q.or(
                'stock.not.is.null,made.not.is.null' +
                  (loose ? ',loose.not.is.null' : ''),
              )
            : q.is('stock', null).is('made', null);
        if (loose && filters.inventory === 'unconfigured')
          q = q.is('loose', null);
      }
      const result = await q
        .order('price_paise', { referencedTable: 'prices' })
        .limit(1, { referencedTable: 'prices' })
        .order('is_primary', { referencedTable: 'images', ascending: false })
        .order('sort_order', { referencedTable: 'images' })
        .order('id', { referencedTable: 'images' })
        .limit(1, { referencedTable: 'images' })
        .order(
          filters.sort === 'name'
            ? 'name'
            : filters.sort === 'recent'
              ? 'created_at'
              : 'sort_order',
          { ascending: filters.sort !== 'recent' },
        )
        .order('id')
        .range(filters.offset, filters.offset + filters.limit - 1)
        .overrideTypes<
          (Pick<
            AdminRow,
            'id' | 'name' | 'slug' | 'status' | 'version' | 'updated_at'
          > & {
            catalogue_is_available?: boolean;
            loose?: Tables<'inventory_pools'> | null;
            packs: { count: number }[];
            prices: { price_paise: number }[];
            members: { count: number }[];
            images: Image[];
          })[],
          { merge: false }
        >();
      return required(queryResult(result)).map((row) => ({
        id: row.id,
        name: row.name,
        slug: row.slug,
        status: row.status,
        version: row.version,
        updatedAt: row.updated_at,
        ...(inventoryList ? { looseStock: row.loose ?? null } : {}),
        variantCount: row.packs[0]?.count ?? 0,
        collectionCount: row.members[0]?.count ?? 0,
        startingPricePaise: row.prices[0]
          ? safePaise(row.prices[0].price_paise)
          : null,
        image: row.images.flatMap(media)[0] ?? null,
        availability: row.catalogue_is_available ? 'available' : 'unavailable',
      }));
    },
    async products(filters: AdminQuery) {
      if (filters.availability === 'available') return [];
      const rows = required(
        queryResult(
          await adminQuery(db, filters, ordered, looseStock)
            .order(
              filters.sort === 'name'
                ? 'name'
                : filters.sort === 'recent'
                  ? 'created_at'
                  : 'sort_order',
              { ascending: filters.sort !== 'recent' },
            )
            .order('id')
            .range(filters.offset, filters.offset + filters.limit - 1)
            .overrideTypes<AdminRow[], { merge: false }>(),
        ),
      );
      return rows.map(adminProduct);
    },
    async product(id: string) {
      const row = required(
        queryResult(
          await adminQuery(db, {}, ordered, looseStock)
            .eq('id', id)
            .maybeSingle()
            .overrideTypes<AdminRow, { merge: false }>(),
        ),
      );
      const item = adminProduct(row);
      if (!lifecycle || row.status !== 'published') return item;
      const states = required(
        queryResult(
          await db.rpc('catalogue_public_availability', { product_ids: [id] }),
        ),
      );
      return {
        ...item,
        availability: states.some((entry) => entry.state === 'available')
          ? 'available'
          : states.some((entry) => entry.state === 'paused')
            ? 'paused'
            : states.some((entry) => entry.state === 'out_of_stock')
              ? 'out_of_stock'
              : 'unavailable',
      };
    },
    async variants(id: string, page: Page & { sku?: string }) {
      required(
        queryResult(
          await db.from('products').select('id').eq('id', id).maybeSingle(),
        ),
      );
      let query = db
        .from('product_variants')
        .select(
          adminVariantFields +
            (ordered ? ',display_position,identity_locked' : ''),
        )
        .eq('product_id', id);
      if (page.sku) query = query.eq('sku', page.sku);
      if (ordered)
        query = query.order('display_position', { nullsFirst: false });
      const rows = required(
        queryResult(
          await query
            .order('piece_count')
            .order('id')
            .limit(1, { referencedTable: 'capacity' })
            .range(page.offset, page.offset + page.limit - 1)
            .overrideTypes<AdminPack[], { merge: false }>(),
        ),
      );
      const loose =
        looseStock &&
        !!queryResult(
          await db
            .from('inventory_pools')
            .select('product_id')
            .eq('product_id', id)
            .maybeSingle(),
        );
      return rows.map((row) => adminPack(row, loose));
    },
    async collections(page: Page) {
      return required(
        queryResult(
          await db
            .from('collections')
            .select(fields)
            .order('sort_order')
            .order('id')
            .range(page.offset, page.offset + page.limit - 1),
        ),
      ).map(adminCollection);
    },
    async collection(id: string) {
      return adminCollection(
        required(
          queryResult(
            await db
              .from('collections')
              .select(fields)
              .eq('id', id)
              .maybeSingle(),
          ),
        ),
      );
    },
  };
}
