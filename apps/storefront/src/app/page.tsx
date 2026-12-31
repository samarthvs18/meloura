import { Suspense } from 'react';
import { navigation } from '../browse/navigation';
import { Header, Footer } from '../components/primitives';
import { CollectionCard } from '../components/catalogue';
import { sections } from '../home/content';
import { BotanicalHero } from '../home/hero';
import { FeaturedMenu } from '../home/menu';
import {
  demoCatalogue,
  liveCatalogue,
  presentProduct,
  readCollections,
  sampleCatalogue,
} from '../lib/catalogue-server';
import '../components/atelier.css';
import '../home/home.css';
export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'MÉLOURA · Chocolate Atelier',
  robots: { index: false, follow: false },
};
async function HomepageCatalogue() {
  try {
    const demo = demoCatalogue() ? await sampleCatalogue() : undefined;
    const [items, groups] = await Promise.all([
      demo
        ? demo.publishedProducts
        : liveCatalogue()
            .featured({ limit: 8 })
            .then((page) => page.items.map(presentProduct)),
      readCollections(),
    ]);
    const collection =
      demo?.atelier ??
      groups.items.find((group) => group.featured) ??
      groups.items[0];
    return (
      <>
        {items.length ? (
          <FeaturedMenu items={items} />
        ) : (
          <section id="chocolates" className="menu-section">
            <h2>The Chocolate Menu</h2>
            <p>No featured chocolates to display.</p>
            <a href="/shop">Explore the shop</a>
          </section>
        )}
        {collection && (
          <div className="spotlight">
            <CollectionCard
              collection={collection}
              href={'/collections/' + collection.slug}
            />
          </div>
        )}
      </>
    );
  } catch {
    return (
      <section id="chocolates" className="menu-section" role="alert">
        <h2>Catalogue unavailable</h2>
        <a href="/shop">Try the shop</a>
      </section>
    );
  }
}
export default function Home() {
  const visible = sections.filter((s) => s.visible);
  return (
    <div className="atelier-ui home" id="top">
      <a href="#content" className="skip">
        Skip to content
      </a>
      <Header links={navigation} bag />
      <main id="content">
        {visible.map((s) => {
          switch (s.kind) {
            case 'hero':
              return (
                <div key={s.kind}>
                  <BotanicalHero content={s} menu />
                  <Suspense
                    fallback={
                      <section
                        id="chocolates"
                        className="menu-section"
                        role="status"
                      >
                        Loading chocolates…
                      </section>
                    }
                  >
                    <HomepageCatalogue />
                  </Suspense>
                </div>
              );
            case 'social':
              return (
                <section key={s.kind} id="social" className="social">
                  <h2>MÉLOURA on Instagram</h2>
                  <a href={s.url}>{s.handle} ↗</a>
                </section>
              );
            default:
              return (
                <section key={s.kind} className="social">
                  <p>{s.text}</p>
                </section>
              );
          }
        })}
      </main>
      <Footer />
    </div>
  );
}
