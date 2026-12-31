import Link from 'next/link';
import { Discovery, Intro, metadataFor } from '../../../browse/frames';
import { filtersFor } from '../../../browse/live-query';
import { readCollections } from '../../../lib/catalogue-server';

export const dynamic = 'force-dynamic';
export const metadata = metadataFor(
  'Collections',
  'Discover the chocolate collections from MÉLOURA.',
  '/collections',
);
export default async function Collections({
  searchParams,
}: {
  searchParams: Promise<Parameters<typeof filtersFor>[0]>;
}) {
  const { filters } = filtersFor(await searchParams);
  const data = await readCollections(filters.offset);
  return (
    <>
      <Intro title="Collections" />
      <Discovery collections={data.items} />
      {(filters.offset > 0 || data.nextOffset !== null) && (
        <nav className="resultbar" aria-label="Collection pages">
          {filters.offset > 0 && (
            <Link
              href={`/collections?offset=${Math.max(0, filters.offset - 30)}`}
            >
              Previous page
            </Link>
          )}
          {data.nextOffset !== null && (
            <Link href={`/collections?offset=${data.nextOffset}`}>
              Next page
            </Link>
          )}
        </nav>
      )}
    </>
  );
}
