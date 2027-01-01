import { cache } from 'react';
import { ApiError, apiClient, catalogueClient } from '@meloura/api-client';
import {
  slug as validSlug,
  type CatalogueOutput,
  type publicCatalogueProduct,
  type publicCatalogueCollection,
} from '@meloura/contracts';
import type { Collection, Product } from '@meloura/contracts/catalogue';
import { approvedStorageImage } from './storage-image';

export function catalogueOrigin() {
  return new URL(
    process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:8787',
  ).origin;
}

export function demoCatalogue() {
  const target = new URL(catalogueOrigin());
  return (
    process.env.NODE_ENV === 'development' &&
    process.env.STOREFRONT_CATALOGUE_MODE === 'demo' &&
    target.port === '8787' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(target.hostname)
  );
}

export const sampleCatalogue = cache(
  () => import('@meloura/contracts/development-catalogue'),
);

export async function catalogueTransport(
  url: RequestInfo | URL,
  init?: RequestInit,
) {
  if (process.env.NEXT_PUBLIC_STAGING_MODE === 'read-only') {
    const { getCloudflareContext } = await import('@opennextjs/cloudflare');
    const { API } = getCloudflareContext().env as unknown as {
      API: { fetch(request: Request): Promise<Response> };
    };
    return API.fetch(new Request(url, init));
  }
  return fetch(url, { ...init, cache: 'no-store' });
}

export function liveCatalogue() {
  return catalogueClient(
    apiClient(catalogueOrigin(), {
      transport: catalogueTransport,
    }),
  ).public;
}

export function presentProduct(
  row: CatalogueOutput<typeof publicCatalogueProduct>,
): Product {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    publication: 'published',
    cataloguePricePaise: row.startingPricePaise,
    catalogueAvailability: row.availability,
    metadata: row.description ? { description: row.description } : {},
    variants: row.variants.map(({ id, pieces, pricePaise, availability }) => ({
      id,
      pieces,
      pricePaise,
      inventory:
        (availability ?? row.availability) === 'available'
          ? 'available'
          : 'unavailable',
      availability,
    })),
    images: row.images.flatMap((image) =>
      image.width && image.height
        ? [
            {
              ...approvedStorageImage(
                {
                  assetId: image.assetId,
                  alt: image.alt ?? '',
                  width: image.width,
                  height: image.height,
                },
                catalogueOrigin(),
              ),
              primary: image.primary,
            },
          ]
        : [],
    ),
  };
}

export function presentCollection(
  row: CatalogueOutput<typeof publicCatalogueCollection>,
): Collection {
  return {
    id: row.id,
    slug: row.slug,
    title: row.name,
    description: row.description ?? '',
    publication: 'published',
    preview: row.informational,
    productIds: [],
    featured: row.featured,
    seoTitle: row.seoTitle ?? undefined,
    seoDescription: row.seoDescription ?? undefined,
    images: row.image
      ? [approvedStorageImage(row.image, catalogueOrigin(), true)]
      : [],
  };
}

export const readProduct = cache(async (slug: string) => {
  if (!validSlug.safeParse(slug).success) return null;
  if (demoCatalogue()) {
    const demo = await sampleCatalogue();
    const product = demo.publishedProducts.find((p) => p.slug === slug);
    return product
      ? {
          product,
          collectionIds: demo.publishedCollections
            .filter((c) => c.productIds.includes(product.id))
            .map((c) => c.id),
        }
      : null;
  }
  try {
    const row = await liveCatalogue().product(slug);
    return { product: presentProduct(row), collectionIds: row.collectionIds };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
});

export const readCollection = cache(async (slug: string) => {
  if (!validSlug.safeParse(slug).success) return null;
  if (demoCatalogue())
    return (
      (await sampleCatalogue()).publishedCollections.find(
        (c) => c.slug === slug,
      ) ?? null
    );
  try {
    return presentCollection(await liveCatalogue().collection(slug));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
});

export const readCollections = cache(async (offset = 0) => {
  if (demoCatalogue())
    return {
      items: (await sampleCatalogue()).publishedCollections,
      nextOffset: null,
    };
  const data = await liveCatalogue().collections({ limit: 30, offset });
  return {
    items: data.items.map(presentCollection),
    nextOffset: data.nextOffset,
  };
});
