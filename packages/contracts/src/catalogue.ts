export type Publication = 'draft' | 'published' | 'archived';
export type Inventory = 'unknown' | 'available' | 'unavailable';
export interface ProductImage {
  id: string;
  src: string;
  alt: string;
  ratio: number;
  primary?: boolean;
  srcSet?: string;
  placeholder: boolean;
}
export interface Variant {
  id: string;
  pieces: number;
  pricePaise: number | null;
  inventory: Inventory;
  availability?: 'available' | 'unavailable' | 'paused' | 'out_of_stock';
}
export interface Product {
  slug: string;
  id: string;
  name: string;
  publication: Publication;
  variants: Variant[];
  images: ProductImage[];
  cataloguePricePaise?: number | null;
  catalogueAvailability?: Variant['availability'];
  metadata: Partial<
    Record<
      | 'ingredients'
      | 'allergens'
      | 'composition'
      | 'weight'
      | 'shelfLife'
      | 'storage'
      | 'cocoaPercentage'
      | 'packaging'
      | 'delivery'
      | 'alcoholContent'
      | 'description',
      string
    >
  >;
}
export interface Collection {
  slug: string;
  id: string;
  title: string;
  description: string;
  publication: Publication;
  preview: boolean;
  productIds: string[];
  images: ProductImage[];
  featured?: boolean;
  seoTitle?: string;
  seoDescription?: string;
}
export function startingPrice(variants: Variant[]) {
  const prices = variants
    .filter((v) => v.inventory !== 'unavailable')
    .map((v) => v.pricePaise)
    .filter((p) => p !== null);
  return prices.length ? Math.min(...prices) : null;
}
export function subtotal(variant: Variant | undefined, quantity: number) {
  if (
    !variant ||
    variant.pricePaise === null ||
    variant.inventory === 'unavailable' ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1
  )
    return null;
  const total = variant.pricePaise * quantity;
  return Number.isSafeInteger(total) ? total : null;
}
