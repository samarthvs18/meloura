import { Breadcrumbs } from '../components/primitives';
import { ProductImage } from '../components/catalogue';
import type {
  Collection,
  ProductImage as Image,
} from '@meloura/contracts/catalogue';
import type { Metadata } from 'next';
export function metadataFor(
  title: string,
  description: string,
  path: string,
  image?: Image,
): Metadata {
  const origin = process.env.STOREFRONT_ORIGIN;
  return {
    title: title + ' · MÉLOURA',
    description,
    openGraph: {
      title,
      description,
      ...(image ? { images: [{ url: image.src, alt: image.alt }] } : {}),
    },
    robots: { index: false, follow: false },
    alternates: origin ? { canonical: new URL(path, origin).href } : undefined,
  };
}
export function Intro({
  title,
  collection = false,
}: {
  title: string;
  collection?: boolean;
}) {
  return (
    <header className="browse-intro">
      <Breadcrumbs
        items={[
          { name: 'Home', href: '/' },
          ...(collection
            ? [{ name: 'Collections', href: '/collections' }]
            : []),
          { name: title },
        ]}
      />
      <h1>{title}</h1>
      <img
        aria-hidden="true"
        alt=""
        src="/studies/botanical-540.webp"
        width="540"
        height="360"
      />
    </header>
  );
}
export function Discovery({
  heading,
  collections,
}: {
  heading?: string;
  collections: Collection[];
}) {
  return (
    <section className="discovery" aria-label="Collection discovery">
      {heading && <h2>{heading}</h2>}
      {!collections.length && <p>No collections to display.</p>}
      <div className="discovery-grid">
        {collections.map((c) => (
          <a
            className="discovery-card"
            href={'/collections/' + c.slug}
            key={c.id}
          >
            <ProductImage
              image={c.images.find((i) => i.primary) ?? c.images[0]}
            />
            <div>
              <small>
                {c.preview ? 'Collection preview' : 'Chocolate collection'}
              </small>
              <h2>
                {c.title} <span aria-hidden="true">↗</span>
              </h2>
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
