import {
  startingPrice,
  type Collection,
  type Product,
} from '@meloura/contracts/catalogue';
type Params = Pick<URLSearchParams, 'get'>;
function paise(raw: string | null) {
  return raw && /^\d+(\.\d{1,2})?$/.test(raw)
    ? Math.round(Number(raw) * 100)
    : null;
}
export function discover(
  items: Product[],
  collections: Collection[],
  params: Params,
) {
  const term = params.get('q')?.trim().toLocaleLowerCase() ?? '';
  const slug = params.get('collection');
  const group = collections.find(
    (c) => c.slug === slug && c.publication === 'published',
  );
  const pack = Number(params.get('pack'));
  const min = paise(params.get('min')),
    max = paise(params.get('max'));
  const sort = params.get('sort');
  const rows = items
    .filter(
      (p) =>
        p.publication === 'published' &&
        p.name.toLocaleLowerCase().includes(term) &&
        (!slug || group?.productIds.includes(p.id)),
    )
    .flatMap((product) => {
      const variants = product.variants.filter(
        (v) => !pack || v.pieces === pack,
      );
      if (pack && !variants.some((v) => v.inventory !== 'unavailable'))
        return [];
      const price = startingPrice(variants);
      if (
        (min !== null && (price === null || price < min)) ||
        (max !== null && (price === null || price > max))
      )
        return [];
      return [{ product, price }];
    });
  if (sort === 'name')
    rows.sort((a, b) => a.product.name.localeCompare(b.product.name, 'en'));
  if (sort === 'asc' || sort === 'desc')
    rows.sort((a, b) =>
      a.price === null
        ? Number(b.price !== null)
        : b.price === null
          ? -1
          : (a.price - b.price) * (sort === 'asc' ? 1 : -1),
    );
  return rows.map((r) => r.product);
}
