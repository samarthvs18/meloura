import { notFound } from 'next/navigation';
import type { Product } from '@meloura/contracts/catalogue';
import { Breadcrumbs } from '../../../../components/primitives';
import { MenuGrid } from '../../../../home/menu';
import { ProductGallery } from '../../../../product/gallery';
import { Purchase } from '../../../../product/purchase';
import { relatedProducts } from '../../../../product/model';
import {
  demoCatalogue,
  liveCatalogue,
  presentProduct,
  readCollections,
  readProduct,
  sampleCatalogue,
} from '../../../../lib/catalogue-server';
import { metadataFor } from '../../../../browse/frames';
import '../../../../product/detail.css';
export const dynamic = 'force-dynamic';
type Props = { params: Promise<{ slug: string }> };
async function lookup(params: Props['params']) {
  return (await readProduct((await params).slug)) ?? notFound();
}
export async function generateMetadata({ params }: Props) {
  const { product: p } = await lookup(params);
  return metadataFor(
    p.name,
    p.metadata.description ??
      'View pack sizes and prices for ' + p.name + ' from MÉLOURA.',
    '/products/' + p.slug,
    p.images.find((image) => image.primary) ?? p.images[0],
  );
}
const labels: Record<keyof Product['metadata'], string> = {
  description: 'Description',
  ingredients: 'Ingredients',
  allergens: 'Allergens',
  composition: 'Chocolate composition',
  cocoaPercentage: 'Cocoa percentage',
  weight: 'Weight',
  storage: 'Storage instructions',
  shelfLife: 'Shelf life',
  packaging: 'Packaging',
  delivery: 'Delivery eligibility',
  alcoholContent: 'Alcohol content',
};
function Information({ metadata }: { metadata: Product['metadata'] }) {
  return (
    <>
      {(Object.keys(labels) as (keyof typeof labels)[])
        .filter((k) => metadata[k]?.trim())
        .map((k) => (
          <details key={k} className="product-info">
            <summary>{labels[k]}</summary>
            <p>{metadata[k]}</p>
          </details>
        ))}
    </>
  );
}
export default async function ProductPage({ params }: Props) {
  const result = await lookup(params);
  const p = result.product;
  const groups = (await readCollections()).items.filter((c) =>
    result.collectionIds.includes(c.id),
  );
  const demo = demoCatalogue() ? await sampleCatalogue() : undefined;
  const related = demo
    ? relatedProducts(demo.publishedProducts, p, demo.publishedCollections)
    : result.collectionIds[0]
      ? (
          await liveCatalogue().products({
            collectionId: result.collectionIds[0],
            limit: 5,
          })
        ).items
          .filter((row) => row.id !== p.id)
          .slice(0, 4)
          .map(presentProduct)
      : [];
  return (
    <div className="pdp">
      <Breadcrumbs
        items={[
          { name: 'Home', href: '/' },
          { name: 'Shop', href: '/shop' },
          { name: p.name },
        ]}
      />
      <div className="detail-spread">
        <ProductGallery images={p.images} />
        <section className="detail-copy">
          <div className="members">
            {groups.map((c) => (
              <a href={'/collections/' + c.slug} key={c.id}>
                {c.title}
              </a>
            ))}
          </div>
          <h1>{p.name}</h1>
          <Purchase key={p.id} product={p} />
          <Information metadata={p.metadata} />
        </section>
      </div>
      {related.length > 0 && (
        <section className="related">
          <div className="section-title">
            <h2>More chocolates</h2>
            <span />
          </div>
          <MenuGrid items={related} />
        </section>
      )}
    </div>
  );
}
