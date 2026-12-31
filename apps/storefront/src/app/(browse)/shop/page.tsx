import { Suspense } from 'react';
import Loading from '../../../browse/loading';
import { Browser } from '../../../browse/browser';
import { Discovery, Intro, metadataFor } from '../../../browse/frames';
import { LiveResults } from '../../../browse/live-results';
import { filtersFor } from '../../../browse/live-query';
import {
  demoCatalogue,
  readCollection,
  readCollections,
  sampleCatalogue,
} from '../../../lib/catalogue-server';
export const dynamic = 'force-dynamic';
export const metadata = metadataFor(
  'Shop',
  'Browse MÉLOURA chocolates by name, pack size and price.',
  '/shop',
);
async function ShopCatalogue({
  searchParams,
}: {
  searchParams: Promise<Parameters<typeof filtersFor>[0]>;
}) {
  const demo = demoCatalogue();
  const query = filtersFor(await searchParams);
  const [groups, sample, selected] = await Promise.all([
    readCollections(),
    demo ? sampleCatalogue() : undefined,
    !demo && query.collection ? readCollection(query.collection) : null,
  ]);
  const filters =
    selected && !groups.items.some((item) => item.id === selected.id)
      ? [...groups.items, selected]
      : groups.items;
  return (
    <>
      {sample ? (
        <Browser items={sample.publishedProducts} groups={filters} />
      ) : (
        <LiveResults groups={filters} query={query} />
      )}
      <Discovery heading="Explore the collections" collections={groups.items} />
    </>
  );
}

export default function Shop({
  searchParams,
}: {
  searchParams: Promise<Parameters<typeof filtersFor>[0]>;
}) {
  return (
    <>
      <Intro title="Shop chocolates" />
      <Suspense fallback={<Loading />}>
        <ShopCatalogue searchParams={searchParams} />
      </Suspense>
    </>
  );
}
