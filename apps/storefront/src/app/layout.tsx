import '../commerce/commerce.css';
import '@meloura/design-tokens/tokens.css';
import type { ReactNode } from 'react';
import { CatalogueSync } from '../lib/catalogue-sync';
import { BagCatalogue } from '../product/bag';
import { demoCatalogue, sampleCatalogue } from '../lib/catalogue-server';
export const metadata = {
  title: 'MÉLOURA | Storefront',
  robots: { index: false, follow: false },
};
export default async function Layout({ children }: { children: ReactNode }) {
  const demoProducts = demoCatalogue()
    ? (await sampleCatalogue()).publishedProducts
    : undefined;
  return (
    <html lang="en">
      <body
        style={{
          color: 'var(--color-text)',
          background: 'var(--color-background)',
        }}
      >
        <BagCatalogue demoProducts={demoProducts} />
        <CatalogueSync enabled={!demoProducts} />
        {demoProducts && (
          <p className="demo-banner">Local catalogue demonstration</p>
        )}
        {children}
      </body>
    </html>
  );
}
