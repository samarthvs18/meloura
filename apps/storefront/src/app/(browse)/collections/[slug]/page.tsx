import { notFound } from 'next/navigation';
import { Browser } from '../../../../browse/browser';
import { Intro, metadataFor } from '../../../../browse/frames';
import { LiveResults } from '../../../../browse/live-results';
import { filtersFor } from '../../../../browse/live-query';
import { Gallery } from '../../../../components/catalogue';
import {
  demoCatalogue,
  readCollection,
  sampleCatalogue,
} from '../../../../lib/catalogue-server';
export const dynamic = 'force-dynamic';
type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Parameters<typeof filtersFor>[0]>;
};
async function read(params: Props['params']) {
  return (await readCollection((await params).slug)) ?? notFound();
}
export async function generateMetadata({ params }: Props) {
  const c = await read(params);
  return metadataFor(
    c.seoTitle || c.title,
    c.seoDescription || c.description,
    '/collections/' + c.slug,
    c.images[0],
  );
}
export default async function CollectionPage({ params, searchParams }: Props) {
  const c = await read(params);
  const sample = demoCatalogue() ? await sampleCatalogue() : undefined;
  return (
    <>
      <Intro title={c.title} collection />
      {!c.preview && c.images.length > 0 && <Gallery images={c.images} />}
      {!c.preview && c.description && <p>{c.description}</p>}
      {c.preview ? (
        <section className="atelier-preview">
          <Gallery images={c.images} />
          <div>
            <small>Collection preview</small>
            <h2>{c.description || c.title}</h2>
            <p>Catalogue details pending.</p>
            <a href="https://www.instagram.com/themeloura.in/">
              @themeloura.in ↗
            </a>
          </div>
        </section>
      ) : sample ? (
        <Browser
          items={sample.publishedProducts.filter((p) =>
            c.productIds.includes(p.id),
          )}
          groups={sample.publishedCollections}
          scoped
        />
      ) : (
        <LiveResults
          groups={[]}
          scoped={c}
          query={filtersFor(await searchParams)}
        />
      )}
    </>
  );
}
