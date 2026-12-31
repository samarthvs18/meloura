type PageParams = Record<string, string | string[] | undefined>;
const decimal = (value: string, max: number) =>
  /^(0|[1-9]\d{0,14})$/.test(value) && Number(value) <= max
    ? Number(value)
    : undefined;
const rupees = (value: string) => {
  if (!/^\d{1,14}(?:\.\d{1,2})?$/.test(value)) return undefined;
  const [whole, fraction = ''] = value.split('.');
  const result = Number(whole + fraction.padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : undefined;
};
export function filtersFor(params: PageParams) {
  const val = (key: string) =>
    typeof params[key] === 'string' ? params[key] : '';
  const term = val('q').trim();
  const category = val('category');
  const collection = val('collection');
  const sort = val('sort');
  const availability = val('availability');
  const min = rupees(val('min'));
  const max = rupees(val('max'));
  return {
    collection:
      /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(collection) && collection.length <= 120
        ? collection
        : undefined,
    filters: {
      limit: 24,
      offset: decimal(val('offset'), 10_000) ?? 0,
      search:
        term.length <= 80 && !/[%_*\\]/.test(term)
          ? term || undefined
          : undefined,
      categoryId: /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(
        category,
      )
        ? category
        : undefined,
      pieces: decimal(val('pack'), 2147483647) || undefined,
      minPaise:
        min !== undefined && max !== undefined && min > max ? undefined : min,
      maxPaise:
        min !== undefined && max !== undefined && min > max ? undefined : max,
      sort: sort === 'name' || sort === 'recent' ? sort : undefined,
      availability:
        availability === 'available' || availability === 'unavailable'
          ? availability
          : undefined,
    },
  } as const;
}
