'use client';
import { useState } from 'react';
import { startingPrice, type Product } from '@meloura/contracts/catalogue';
import {
  Availability,
  ProductImage,
  ProductCard,
  Price,
} from '../components/catalogue';
import { Overlay } from '../components/primitives';
function productHref(product: Product, pack?: number) {
  const path = '/products/' + encodeURIComponent(product.slug);
  const variant = product.variants.find((v) => v.pieces === pack);
  return variant ? path + '?variant=' + encodeURIComponent(variant.id) : path;
}
export function FeaturedMenu({ items }: { items: Product[] }) {
  return (
    <section className="menu-section" id="chocolates">
      <div className="section-title">
        <h2>The Chocolate Menu</h2>
        <span aria-hidden="true" />
      </div>
      <MenuGrid items={items} />
    </section>
  );
}
export function MenuGrid({
  items,
  pack,
  details = false,
}: {
  items: Product[];
  pack?: number;
  details?: boolean;
}) {
  const [activeId, setActive] = useState<string | null>(null);
  const active = items.find((item) => item.id === activeId);
  return (
    <>
      {' '}
      <div className="menu-grid">
        {items.map((p) => {
          const state = pack
            ? (p.variants.find((variant) => variant.pieces === pack)
                ?.availability ?? p.catalogueAvailability)
            : p.catalogueAvailability;
          return (
            <article key={p.id} className="menu-tile">
              <a className="product-link" href={productHref(p, pack)}>
                <span
                  style={{
                    position: 'absolute',
                    width: 1,
                    height: 1,
                    overflow: 'hidden',
                    clipPath: 'inset(50%)',
                  }}
                >
                  View {p.name}
                </span>
                <ProductImage
                  lazy
                  image={p.images.find((i) => i.primary) ?? p.images[0]}
                  sizes="(max-width:639px) 50vw, 24vw"
                />
              </a>
              <h3>
                <a href={productHref(p, pack)}>{p.name}</a>
              </h3>
              {details && (
                <p className="pack-list">
                  {p.variants.map((v) => v.pieces).join(' · ')} pieces
                </p>
              )}
              {state && (
                <p>
                  <Availability
                    inventory={
                      state === 'available' ? 'available' : 'unavailable'
                    }
                    state={state}
                  />
                </p>
              )}
              <div className="menu-meta">
                <span>
                  {pack ? pack + ' pc · ' : 'From '}
                  <Price
                    paise={
                      p.cataloguePricePaise !== undefined
                        ? p.cataloguePricePaise
                        : startingPrice(
                            pack
                              ? p.variants.filter((v) => v.pieces === pack)
                              : p.variants,
                          )
                    }
                  />
                </span>
                <button
                  onClick={() => setActive(p.id)}
                  aria-label={'Quick view ' + p.name}
                >
                  Quick view <span aria-hidden="true">↗</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
      <Overlay
        open={!!active}
        title="Quick view"
        onClose={() => setActive(null)}
      >
        {active && (
          <ProductCard key={active.id} product={active} initialPack={pack} />
        )}
      </Overlay>
    </>
  );
}
