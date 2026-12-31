import type { CatalogueOutput, merchQuery } from '@meloura/contracts';
import type { privilegedClient } from '../privileged-database';
import { queryResult, required } from './errors';

type Db = ReturnType<typeof privilegedClient>;
type Kind = 'categories' | 'collections';
type Query = CatalogueOutput<typeof merchQuery>;
type GroupRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: string;
  sort_order: number;
  updated_at: string;
  featured?: boolean;
  informational?: boolean;
  seo_title?: string | null;
  seo_description?: string | null;
  links: { count: number }[];
  selected?: { sort_order: number }[];
};
export async function merchGroups(
  db: Db,
  kind: Kind,
  page: Query,
  options: { groupId?: string; seo?: boolean } = {},
) {
  const relation =
    kind === 'categories' ? 'category_products' : 'collection_products';
  const extra =
    kind === 'collections'
      ? ',featured,informational' +
        (options.seo ? ',seo_title,seo_description' : '')
      : '';
  const selected = page.productId
    ? ',selected:' + relation + (page.assigned ? '!inner' : '') + '(sort_order)'
    : '';
  let query = db
    .from(kind)
    .select(
      'id,name,slug,description,status,sort_order,updated_at,links:' +
        relation +
        '(count)' +
        extra +
        selected,
    );
  if (page.productId) query = query.eq('selected.product_id', page.productId);
  if (options.groupId) query = query.eq('id', options.groupId);
  if (page.q) query = query.ilike('name', '%' + page.q + '%');
  if (page.status) query = query.eq('status', page.status);
  const rows = required(
    queryResult(
      await query
        .order(
          page.sort === 'name'
            ? 'name'
            : page.sort === 'updated'
              ? 'updated_at'
              : 'sort_order',
          { ascending: page.sort !== 'updated' },
        )
        .order('id')
        .range(page.offset, page.offset + page.limit - 1)
        .overrideTypes<GroupRow[], { merge: false }>(),
    ),
  );
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    status: row.status,
    updatedAt: row.updated_at,
    position: row.sort_order,
    productCount: row.links[0]?.count ?? 0,
    featured: row.featured ?? false,
    informational: row.informational ?? false,
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    membershipPosition: row.selected?.[0]?.sort_order ?? null,
  }));
}
export async function merchMembers(
  db: Db,
  kind: Kind,
  groupId: string,
  page: Query,
) {
  const select = 'sort_order, products!inner(id,name,slug,status)';
  let request =
    kind === 'categories'
      ? db.from('category_products').select(select).eq('category_id', groupId)
      : db
          .from('collection_products')
          .select(select)
          .eq('collection_id', groupId);
  if (page.q) request = request.ilike('products.name', '%' + page.q + '%');
  if (page.status) request = request.eq('products.status', page.status);
  const rows = required(
    queryResult(
      await request
        .order('sort_order')
        .order('product_id')
        .range(page.offset, page.offset + page.limit - 1),
    ),
  );
  return rows.map(({ products, sort_order }) => ({
    ...products,
    position: sort_order,
  }));
}
