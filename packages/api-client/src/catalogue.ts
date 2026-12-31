import {
  bagStockDemands,
  bagStockResult,
  inventoryCountHistory,
  inventoryPeriodSummary,
  inventoryMovementPage,
  inventoryMovementRecord,
  inventoryOperationalCommand,
  inventoryOperationalReceipt,
  stockIntegrityReport,
  reservationPage,
  reservationDetail,
  adminCatalogueCollection,
  adminCatalogueProduct,
  adminCollectionPage,
  adminPackPage,
  adminProductPage,
  adminProductCounts,
  adminProductSummaryPage,
  inventoryCataloguePage,
  inventoryPoolBalance,
  inventoryPoolCommand,
  inventoryPoolDetail,
  type adminProductListQuery,
  catalogueCategoryPage,
  catalogueCollectionArchive,
  catalogueCollectionCreate,
  catalogueCollectionPage,
  catalogueCollectionUpdate,
  catalogueFacets,
  catalogueMembershipSet,
  catalogueProductArchive,
  catalogueProductCreate,
  catalogueProductPage,
  catalogueReferences,
  catalogueReferenceProducts,
  catalogueProductUpdate,
  catalogueVariantArchive,
  catalogueVariantCreate,
  catalogueVariantUpdate,
  catalogueWritten,
  publicCatalogueCollection,
  publicCatalogueProduct,
  type CatalogueInput,
  type CatalogueOutput,
  type adminCatalogueQuery,
  type catalogueFacetQuery,
  type catalogueQuery,
} from '@meloura/contracts';
import type { apiClient } from './index';

type PublicFilters = Partial<CatalogueOutput<typeof catalogueQuery>>;
type AdminFilters = Partial<CatalogueOutput<typeof adminCatalogueQuery>>;
type Page = { limit?: number; offset?: number };
type Params = Record<string, string | number | undefined>;
const pub = '/v1/catalogue';
const admin = '/v1/admin';

function withQuery(path: string, values: Params) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values))
    if (value !== undefined) query.set(key, String(value));
  const serialized = query.toString();
  return serialized ? path + '?' + serialized : path;
}
const keyed = (path: string, key: string) =>
  path + '/' + encodeURIComponent(key);
const signalOf = (signal?: AbortSignal) => (signal ? { signal } : {});
export function catalogueClient(client: ReturnType<typeof apiClient>) {
  function write(
    method: string,
    path: string,
    data?: unknown,
    signal?: AbortSignal,
  ) {
    return client.request(path, catalogueWritten, {
      ...signalOf(signal),
      method,
      ...(data === undefined
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }),
    });
  }
  const products = admin + '/products';
  const collections = admin + '/collections';
  const variants = admin + '/variants';
  const membership = (collectionId: string, productId: string) =>
    keyed(keyed(collections, collectionId) + '/products', productId);
  return {
    public: {
      products: (filter: PublicFilters = {}, signal?: AbortSignal) =>
        client.request(
          withQuery(pub + '/products', filter),
          catalogueProductPage,
          signalOf(signal),
        ),
      bagStock: (
        data: CatalogueInput<typeof bagStockDemands>,
        signal?: AbortSignal,
      ) =>
        client.request(pub + '/bag-stock', bagStockResult, {
          ...signalOf(signal),
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(bagStockDemands.parse(data)),
        }),
      references: (ids: string[], signal?: AbortSignal) =>
        client.request(
          pub + '/product-references',
          catalogueReferenceProducts,
          {
            ...signalOf(signal),
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(catalogueReferences.parse({ ids })),
          },
        ),
      product: (slug: string, signal?: AbortSignal) =>
        client.request(
          keyed(pub + '/products', slug),
          publicCatalogueProduct,
          signalOf(signal),
        ),
      collections: (page: Page = {}, signal?: AbortSignal) =>
        client.request(
          withQuery(pub + '/collections', page),
          catalogueCollectionPage,
          signalOf(signal),
        ),
      categories: (page: Page = {}, signal?: AbortSignal) =>
        client.request(
          withQuery(pub + '/categories', page),
          catalogueCategoryPage,
          signalOf(signal),
        ),
      collection: (slug: string, signal?: AbortSignal) =>
        client.request(
          keyed(pub + '/collections', slug),
          publicCatalogueCollection,
          signalOf(signal),
        ),
      collectionProducts: (
        slug: string,
        filter: Omit<PublicFilters, 'collectionId'> = {},
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(keyed(pub + '/collections', slug) + '/products', filter),
          catalogueProductPage,
          signalOf(signal),
        ),
      featured: (page: Page = {}, signal?: AbortSignal) =>
        client.request(
          withQuery(pub + '/featured', page),
          catalogueProductPage,
          signalOf(signal),
        ),
      filters: (
        page: Partial<CatalogueOutput<typeof catalogueFacetQuery>> = {},
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(pub + '/filters', page),
          catalogueFacets,
          signalOf(signal),
        ),
    },
    admin: {
      productCounts: (signal?: AbortSignal) =>
        client.request(
          admin + '/product-summary',
          adminProductCounts,
          signalOf(signal),
        ),
      poolReservations: (id: string, filter: Params, signal?: AbortSignal) =>
        client.request(
          withQuery(
            keyed(admin + '/inventory/pools', id) + '/reservations',
            filter,
          ),
          reservationPage,
          signalOf(signal),
        ),
      reservation: (id: string, signal?: AbortSignal) =>
        client.request(
          keyed(admin + '/inventory/reservations', id),
          reservationDetail,
          signalOf(signal),
        ),
      inventoryMovements: (id: string, filter: Params, signal?: AbortSignal) =>
        client.request(
          withQuery(
            keyed(admin + '/inventory/pools', id) + '/movements',
            filter,
          ),
          inventoryMovementPage,
          signalOf(signal),
        ),
      inventoryMovement: (id: string, movement: string, signal?: AbortSignal) =>
        client.request(
          keyed(keyed(admin + '/inventory/pools', id) + '/movements', movement),
          inventoryMovementRecord,
          signalOf(signal),
        ),
      inventorySummary: (
        id: string,
        filter: { from?: string; to?: string },
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(keyed(admin + '/inventory/pools', id) + '/summary', filter),
          inventoryPeriodSummary,
          signalOf(signal),
        ),
      inventoryCounts: (id: string, signal?: AbortSignal) =>
        client.request(
          keyed(admin + '/inventory/pools', id) + '/counts',
          inventoryCountHistory,
          signalOf(signal),
        ),
      inventoryIntegrity: (id: string, signal?: AbortSignal) =>
        client.request(
          keyed(admin + '/inventory/pools', id) + '/integrity',
          stockIntegrityReport,
          signalOf(signal),
        ),
      operateInventory: (
        id: string,
        command: CatalogueInput<typeof inventoryOperationalCommand>,
      ) =>
        client.request(
          keyed(admin + '/inventory/pools', id) + '/operations',
          inventoryOperationalReceipt,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(inventoryOperationalCommand.parse(command)),
          },
        ),
      inventoryPool: (id: string, signal?: AbortSignal) =>
        client.request(
          keyed(admin + '/inventory/pools', id),
          inventoryPoolDetail,
          signalOf(signal),
        ),
      adjustInventory: (
        id: string,
        data: CatalogueInput<typeof inventoryPoolCommand>,
      ) =>
        client.request(
          keyed(admin + '/inventory/pools', id),
          inventoryPoolBalance,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(inventoryPoolCommand.parse(data)),
          },
        ),
      inventoryCatalogue: (
        filter: Partial<CatalogueOutput<typeof adminProductListQuery>> = {},
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(admin + '/inventory/catalogue', filter),
          inventoryCataloguePage,
          signalOf(signal),
        ),
      productSummaries: (
        filter: Partial<CatalogueOutput<typeof adminProductListQuery>> = {},
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(admin + '/product-summaries', filter),
          adminProductSummaryPage,
          signalOf(signal),
        ),
      products: (filter: AdminFilters = {}, signal?: AbortSignal) =>
        client.request(
          withQuery(products, filter),
          adminProductPage,
          signalOf(signal),
        ),
      product: (id: string, signal?: AbortSignal) =>
        client.request(
          keyed(products, id),
          adminCatalogueProduct,
          signalOf(signal),
        ),
      createProduct: (
        data: CatalogueInput<typeof catalogueProductCreate>,
        signal?: AbortSignal,
      ) => write('POST', products, catalogueProductCreate.parse(data), signal),
      updateProduct: (
        id: string,
        data: CatalogueInput<typeof catalogueProductUpdate>,
        signal?: AbortSignal,
      ) =>
        write(
          'PATCH',
          keyed(products, id),
          catalogueProductUpdate.parse(data),
          signal,
        ),
      archiveProduct: (
        id: string,
        data: CatalogueInput<typeof catalogueProductArchive>,
        signal?: AbortSignal,
      ) =>
        write(
          'POST',
          keyed(products, id) + '/archive',
          catalogueProductArchive.parse(data),
          signal,
        ),
      variants: (
        id: string,
        page: Page & { sku?: string } = {},
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(keyed(products, id) + '/variants', page),
          adminPackPage,
          signalOf(signal),
        ),
      createVariant: (
        id: string,
        data: CatalogueInput<typeof catalogueVariantCreate>,
        signal?: AbortSignal,
      ) =>
        write(
          'POST',
          keyed(products, id) + '/variants',
          catalogueVariantCreate.parse(data),
          signal,
        ),
      updateVariant: (
        id: string,
        data: CatalogueInput<typeof catalogueVariantUpdate>,
        signal?: AbortSignal,
      ) =>
        write(
          'PATCH',
          keyed(variants, id),
          catalogueVariantUpdate.parse(data),
          signal,
        ),
      archiveVariant: (
        id: string,
        data: CatalogueInput<typeof catalogueVariantArchive>,
        signal?: AbortSignal,
      ) =>
        write(
          'POST',
          keyed(variants, id) + '/archive',
          catalogueVariantArchive.parse(data),
          signal,
        ),
      collections: (page: Page = {}, signal?: AbortSignal) =>
        client.request(
          withQuery(collections, page),
          adminCollectionPage,
          signalOf(signal),
        ),
      collection: (id: string, signal?: AbortSignal) =>
        client.request(
          keyed(collections, id),
          adminCatalogueCollection,
          signalOf(signal),
        ),
      collectionProducts: (
        id: string,
        filter: Omit<AdminFilters, 'collectionId'> = {},
        signal?: AbortSignal,
      ) =>
        client.request(
          withQuery(keyed(collections, id) + '/products', filter),
          adminProductPage,
          signalOf(signal),
        ),
      createCollection: (
        data: CatalogueInput<typeof catalogueCollectionCreate>,
        signal?: AbortSignal,
      ) =>
        write(
          'POST',
          collections,
          catalogueCollectionCreate.parse(data),
          signal,
        ),
      updateCollection: (
        id: string,
        data: CatalogueInput<typeof catalogueCollectionUpdate>,
        signal?: AbortSignal,
      ) =>
        write(
          'PATCH',
          keyed(collections, id),
          catalogueCollectionUpdate.parse(data),
          signal,
        ),
      archiveCollection: (
        id: string,
        data: CatalogueInput<typeof catalogueCollectionArchive>,
        signal?: AbortSignal,
      ) =>
        write(
          'POST',
          keyed(collections, id) + '/archive',
          catalogueCollectionArchive.parse(data),
          signal,
        ),
      setMembership: (
        collectionId: string,
        productId: string,
        data: CatalogueInput<typeof catalogueMembershipSet>,
        signal?: AbortSignal,
      ) =>
        write(
          'PUT',
          membership(collectionId, productId),
          catalogueMembershipSet.parse(data),
          signal,
        ),
      removeMembership: (
        collectionId: string,
        productId: string,
        signal?: AbortSignal,
      ) =>
        write('DELETE', membership(collectionId, productId), undefined, signal),
    },
  };
}
