import type { Collection, Product } from './catalogue';
const pieces = [1, 2, 3, 6, 8];
function menuProduct(
  id: string,
  name: string,
  prices: readonly [number, number, number, number, number],
): Product {
  return {
    id,
    slug: id,
    name,
    publication: 'published',
    images: [],
    metadata: {},
    variants: prices.map((pricePaise, i) => ({
      id: id + '-' + pieces[i],
      pieces: pieces[i],
      pricePaise,
      inventory: 'unknown',
    })),
  };
}
export const products = [
  menuProduct(
    'ivory-pistachio',
    'Ivory Pistachio',
    [2500, 4900, 9500, 15900, 21500],
  ),
  menuProduct('hazel-amour', 'Hazel Amour', [2500, 4500, 8500, 14500, 18900]),
  menuProduct(
    'midnight-biscoff',
    'Midnight Biscoff',
    [2900, 5900, 10500, 18900, 24900],
  ),
  menuProduct(
    'the-rum-affair',
    'The Rum Affair',
    [2500, 4500, 8900, 15500, 20500],
  ),
];
export const atelier: Collection = {
  id: 'nut-fruit-atelier',
  slug: 'nut-and-fruit-atelier',
  title: 'The Nut & Fruit Atelier',
  description: 'A blend of rich chocolate, crunchy nuts and dried fruits.',
  publication: 'published',
  preview: true,
  productIds: [],
  images: [
    {
      id: 'atelier-study',
      src: '/studies/atelier.jpg',
      srcSet: '/studies/atelier-small.jpg 520w, /studies/atelier.jpg 1100w',
      alt: 'Illustrative study of elongated chocolates with visible inclusions',
      ratio: 1.65,
      primary: true,
      placeholder: true,
    },
  ],
};

// Temporary editorial studies assigned by record; owner photographs take precedence.
const menuStudies: Record<string, string> = {
  'ivory-pistachio': 'ivory',
  'hazel-amour': 'hazel',
  'midnight-biscoff': 'midnight',
  'the-rum-affair': 'rum',
};
export function withMenuStudy(product: Product): Product {
  const asset = menuStudies[product.id];
  if (product.images.length || !asset) return product;
  const base = '/studies/' + asset;
  return {
    ...product,
    images: [
      {
        id: 'study-' + asset,
        src: base + '-620.webp',
        srcSet: base + '-320.webp 320w, ' + base + '-620.webp 620w',
        alt: 'Temporary chocolate still life for the menu preview',
        ratio: 1.2,
        primary: true,
        placeholder: true,
      },
    ],
  };
}

export const collections: Collection[] = [
  {
    id: 'original-menu',
    slug: 'the-chocolate-menu',
    title: 'The Chocolate Menu',
    description: 'Explore the chocolate menu by pack size.',
    publication: 'published',
    preview: false,
    productIds: [
      'ivory-pistachio',
      'hazel-amour',
      'midnight-biscoff',
      'the-rum-affair',
    ],
    images: withMenuStudy(products[0]).images,
  },
  atelier,
];
export const publishedCollections = collections.filter(
  (c) => c.publication === 'published',
);
export const publishedProducts = products
  .filter((p) => p.publication === 'published')
  .map(withMenuStudy);
