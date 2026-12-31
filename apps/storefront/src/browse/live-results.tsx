import type { Collection } from '@meloura/contracts/catalogue';
import { liveCatalogue, presentProduct } from '../lib/catalogue-server';
import { filtersFor } from './live-query';
import { LiveBrowser } from './live-browser';

export async function LiveResults({
  query,
  groups,
  scoped,
}: {
  query: ReturnType<typeof filtersFor>;
  groups: Collection[];
  scoped?: Collection;
}) {
  const api = liveCatalogue();
  const collection =
    scoped ?? groups.find((item) => item.slug === query.collection);
  const filter = {
    ...query.filters,
    collectionId: scoped ? undefined : collection?.id,
  };
  const unavailableGroup = !!query.collection && !scoped && !collection;
  const [listing, facets, categories] = await Promise.all([
    unavailableGroup
      ? { items: [], nextOffset: null }
      : scoped
        ? api.collectionProducts(scoped.slug, filter)
        : api.products(filter),
    api
      .filters({ limit: 100 })
      .catch(() => ({ packSizes: [] as number[], unavailable: true as const })),
    api.categories({ limit: 100 }),
  ]);
  const packs = [
    ...new Set([
      ...(filter.pieces ? [filter.pieces] : []),
      ...facets.packSizes,
    ]),
  ].sort((a, b) => a - b);
  return (
    <>
      {'unavailable' in facets && (
        <p role="status">Pack-size options are temporarily unavailable.</p>
      )}
      <LiveBrowser
        items={listing.items.map(presentProduct)}
        groups={groups}
        categories={categories.items}
        packs={packs}
        offset={filter.offset}
        limit={filter.limit}
        nextOffset={listing.nextOffset}
        scoped={!!scoped}
      />
    </>
  );
}
