import type { Product } from '@meloura/contracts/catalogue';
import { createLine, validQuantity, type BagLine } from '../product/model';
export interface CartLine extends BagLine {
  slug: string;
  unavailable?: boolean;
  missingPrice?: boolean;
}
export interface Cart {
  lines: CartLine[];
  warnings: string[];
  authoritative?: {
    packs: number;
    pieces: number;
    merchandise: number | null;
    ready: boolean;
  };
  notice?: string;
  pending?: boolean;
  savedSelections?: boolean;
}
export function reconcile(raw: string, products: Product[]): Cart {
  const lines: CartLine[] = [],
    warnings: string[] = [];
  try {
    const data = JSON.parse(raw);
    const entries = Array.isArray(data)
      ? data
      : data?.version === 2
        ? data.lines
        : null;
    if (!Array.isArray(entries) || entries.length > 20) throw Error();
    for (const ref of entries) {
      if (
        !ref ||
        typeof ref.variantId !== 'string' ||
        !validQuantity(ref.quantity) ||
        lines.some((l) => l.variantId === ref.variantId)
      ) {
        warnings.push('An invalid bag entry was skipped.');
        continue;
      }
      const product = products.find(
        (p) =>
          p.publication === 'published' &&
          (ref.productId === undefined || p.id === ref.productId) &&
          p.variants.some((v) => v.id === ref.variantId),
      );
      const variant = product?.variants.find((v) => v.id === ref.variantId);
      if (
        product &&
        variant?.pricePaise != null &&
        ref.pricePaise !== undefined &&
        ref.pricePaise !== variant.pricePaise
      )
        warnings.push(product.name + ' has an updated pack price.');
      const line =
        product && variant && createLine(product, variant, ref.quantity);
      if (!line) {
        warnings.push('A selected pack is no longer available.');
        continue;
      }
      lines.push({ ...line, slug: product.slug });
    }
  } catch {
    warnings.push('Your saved bag could not be read.');
  }
  return { lines, warnings: [...new Set(warnings)] };
}
export function totals(lines: BagLine[], feePaise = 0) {
  let packs = 0;
  let pieces = 0;
  let merchandise = 0n;
  for (const l of lines) {
    packs += l.quantity;
    pieces += l.quantity * l.pieces;
    merchandise += BigInt(l.pricePaise) * BigInt(l.quantity);
  }
  const payable = merchandise + BigInt(feePaise);
  const max = BigInt(Number.MAX_SAFE_INTEGER);
  return {
    packs,
    pieces,
    merchandise: merchandise <= max ? Number(merchandise) : null,
    payable: payable <= max ? Number(payable) : null,
  };
}
