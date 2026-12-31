import {
  subtotal,
  type Variant,
  type Product,
  type Collection,
} from '@meloura/contracts/catalogue';
export const maxPacks = 99;
export function eligible(v: Variant) {
  return (
    v.inventory !== 'unavailable' &&
    v.pricePaise !== null &&
    Number.isSafeInteger(v.pricePaise) &&
    v.pricePaise >= 0
  );
}
export function chooseVariant(variants: Variant[], requested: string | null) {
  const choices = variants.filter(eligible);
  return (
    choices.find((v) => v.id === requested) ??
    choices.sort((a, b) => a.pricePaise! - b.pricePaise!)[0]
  );
}
export function validQuantity(q: number) {
  return Number.isInteger(q) && q >= 1 && q <= maxPacks;
}
export function purchase(v: Variant | undefined, q: number) {
  if (!v || !eligible(v) || !validQuantity(q)) return null;
  const price = subtotal(v, q);
  return price === null ? null : { pieces: v.pieces * q, subtotal: price };
}
export function resolveProduct(items: Product[], slug: string) {
  return items.find((p) => p.slug === slug && p.publication === 'published');
}
export function relatedProducts(
  items: Product[],
  current: Product,
  groups: Collection[],
) {
  const siblings = new Set(
    groups
      .filter(
        (c) =>
          c.publication === 'published' && c.productIds.includes(current.id),
      )
      .flatMap((c) => c.productIds),
  );
  return items
    .filter((p) => p.publication === 'published' && p.id !== current.id)
    .sort((a, b) => Number(siblings.has(b.id)) - Number(siblings.has(a.id)))
    .slice(0, 4);
}
export function primaryIndex(images: Product['images']) {
  return Math.max(
    0,
    images.findIndex((i) => i.primary),
  );
}
export interface BagLine {
  productId: string;
  variantId: string;
  pieces: number;
  quantity: number;
  pricePaise: number;
  name: string;
  image?: string;
}
export type BagRef = Pick<BagLine, 'variantId' | 'quantity'>;
export function createLine(p: Product, v: Variant, q: number): BagLine | null {
  if (
    p.publication !== 'published' ||
    !p.variants.some((item) => item.id === v.id) ||
    !purchase(v, q) ||
    v.pricePaise === null
  )
    return null;
  return {
    productId: p.id,
    variantId: v.id,
    pieces: v.pieces,
    quantity: q,
    pricePaise: v.pricePaise,
    name: p.name,
    image: p.images[primaryIndex(p.images)]?.src,
  };
}
export function mergeLine(refs: BagRef[], line: BagLine): BagRef[] | null {
  const existing = refs.find((r) => r.variantId === line.variantId);
  const quantity = (existing?.quantity ?? 0) + line.quantity;
  if (!validQuantity(line.quantity) || !validQuantity(quantity)) return null;
  return [
    ...refs.filter((r) => r.variantId !== line.variantId),
    { variantId: line.variantId, quantity },
  ];
}
