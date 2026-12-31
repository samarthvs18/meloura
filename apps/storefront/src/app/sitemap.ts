import type { MetadataRoute } from 'next';
import { liveCatalogue } from '../lib/catalogue-server';
export const dynamic = 'force-dynamic';
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // M3.2 environments remain private. Enabling indexing requires an independent launch decision.
  if (process.env.STOREFRONT_DISCOVERY !== 'published') return [];
  const origin = process.env.STOREFRONT_ORIGIN;
  if (!origin) return [];
  const api = liveCatalogue();
  const [products, collections] = await Promise.all([
    api.products({ limit: 100 }),
    api.collections({ limit: 100 }),
  ]);
  return [
    ...products.items.map(({ slug }) => ({
      url: new URL('/products/' + slug, origin).href,
    })),
    ...collections.items.map(({ slug }) => ({
      url: new URL('/collections/' + slug, origin).href,
    })),
  ];
}
