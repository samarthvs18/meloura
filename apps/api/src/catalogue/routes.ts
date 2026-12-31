import { registerLifecycle } from './lifecycle';
import { Hono, type Context } from 'hono';
import {
  catalogueRevision,
  revisionTag,
  adminCatalogueQuery,
  adminProductListQuery,
  adminProductCounts,
  adminProductSummaryPage,
  bagStockDemands,
  bagStockResult,
  inventoryCountHistory,
  inventoryPeriodQuery,
  inventoryPeriodSummary,
  inventoryMovementPage,
  inventoryMovementQuery,
  inventoryMovementRecord,
  inventoryOperationalCommand,
  inventoryOperationalReceipt,
  stockIntegrityReport,
  reservationListQuery,
  reservationPage,
  reservationDetail,
  inventoryCataloguePage,
  inventoryPoolBalance,
  inventoryPoolCommand,
  inventoryPoolDetail,
  adminCollectionPage,
  adminCatalogueCollection,
  adminCatalogueProduct,
  adminPackPage,
  adminPackQuery,
  adminProductPage,
  catalogueCategoryPage,
  catalogueCollectionArchive,
  catalogueCollectionCreate,
  catalogueCollectionPage,
  catalogueCollectionUpdate,
  catalogueFacetQuery,
  catalogueFacets,
  catalogueMembershipSet,
  cataloguePageQuery,
  catalogueProductArchive,
  catalogueProductCreate,
  catalogueProductPage,
  catalogueProductUpdate,
  catalogueQuery,
  catalogueReferences,
  catalogueReferenceProducts,
  catalogueVariantArchive,
  catalogueVariantCreate,
  catalogueVariantUpdate,
  catalogueWritten,
  id,
  publicCatalogueCollection,
  type CatalogueOutput,
  publicCatalogueProduct,
  slug,
} from '@meloura/contracts';
import {
  merchKind,
  merchQuery,
  merchGroup,
  merchPage,
  merchProductPage,
  categoryCreate,
  categoryUpdate,
  merchCollectionCreate,
  merchCollectionUpdate,
  merchMembership,
  merchBatch,
  merchUnlink,
} from '@meloura/contracts';
import { merchGroups, merchMembers } from '../repositories/merchandising';
import type { Json } from '@meloura/database';
import { requireStaff, type StaffPermission } from '../authorization';
import { requestClient } from '../database';
import type { Bindings } from '../env';
import { readBounded } from '../media/png';
import { privilegedClient } from '../privileged-database';
import {
  protectedCatalogue,
  publicCatalogue,
} from '../repositories/catalogue-api';
import {
  input,
  queryResult,
  RepositoryError,
  required,
  type ErrorCode,
} from '../repositories/errors';
import { staffEnvironment } from '../staff-environment';

type Env = {
  Bindings: Bindings;
  Variables: { verifiedUserId: string; requestId: string };
};
type CatalogueContext = Context<Env>;
type Validator<T> = Parameters<typeof input<T>>[0];
const errors: Record<ErrorCode, 400 | 401 | 403 | 404 | 409 | 422 | 503 | 500> =
  {
    invalid_input: 400,
    unauthorized: 401,
    forbidden: 403,
    not_found: 404,
    unique: 409,
    foreign_key: 409,
    check: 422,
    conflict: 409,
    unavailable: 503,
    network: 503,
    internal: 500,
  };
function errorResponse(c: CatalogueContext, error: unknown) {
  const code = error instanceof RepositoryError ? error.code : 'internal';
  return c.json(
    { error: { code: code.toUpperCase(), requestId: c.get('requestId') } },
    errors[code],
  );
}
function configure(app: Hono<Env>) {
  app.use('*', async (c, next) => {
    const correlation = crypto.randomUUID();
    c.set('requestId', correlation);
    c.header('X-Request-Id', correlation);
    c.header('Cache-Control', 'no-store');
    await next();
  });
  app.onError((error, c) => errorResponse(c, error));
}
function query<T>(c: CatalogueContext, schema: Validator<T>) {
  const entries = [...new URL(c.req.url).searchParams];
  if (new Set(entries.map(([key]) => key)).size !== entries.length)
    throw new RepositoryError('invalid_input');
  return input(schema, Object.fromEntries(entries));
}
function noQuery(c: CatalogueContext) {
  if (new URL(c.req.url).search) throw new RepositoryError('invalid_input');
}
async function body<T>(c: CatalogueContext, schema: Validator<T>) {
  if (
    c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  )
    throw new RepositoryError('invalid_input');
  let value: unknown;
  try {
    value = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        await readBounded(c.req.raw.body, 16384),
      ),
    );
  } catch {
    throw new RepositoryError('invalid_input');
  }
  return input(schema, value);
}
function pagination<T>(items: T[], page: { limit: number; offset: number }) {
  const next = page.offset + page.limit;
  return {
    items,
    limit: page.limit,
    offset: page.offset,
    nextOffset: items.length === page.limit && next <= 10000 ? next : null,
  };
}
const orderedVariants = (env: Bindings) =>
  env.APP_ENV === 'development' ||
  env.APP_ENV === 'test' ||
  env.CATALOGUE_VARIANT_ORDER === 'enabled';
const merchandisingEnabled = (env: Bindings) =>
  env.APP_ENV === 'development' ||
  env.APP_ENV === 'test' ||
  env.CATALOGUE_MERCHANDISING === 'enabled';
const lifecycleEnabled = (env: Bindings) =>
  env.APP_ENV === 'development' ||
  env.APP_ENV === 'test' ||
  env.CATALOGUE_LIFECYCLE === 'enabled';
const publicService = (c: CatalogueContext) =>
  publicCatalogue(
    requestClient(c.env),
    orderedVariants(c.env),
    merchandisingEnabled(c.env),
    lifecycleEnabled(c.env),
  );
const inventoryEnabled = (env: Bindings) =>
  env.APP_ENV === 'development' || env.APP_ENV === 'test';
const adminService = (c: CatalogueContext) =>
  protectedCatalogue(
    privilegedClient(c.env),
    orderedVariants(c.env),
    lifecycleEnabled(c.env),
    inventoryEnabled(c.env),
  );
export const cataloguePublicRoutes = new Hono<Env>();
configure(cataloguePublicRoutes);
cataloguePublicRoutes.get('/products', async (c) => {
  const q = query(c, catalogueQuery);
  return c.json(
    catalogueProductPage.parse(
      pagination(await publicService(c).products(q), q),
    ),
  );
});
cataloguePublicRoutes.post('/product-references', async (c) => {
  noQuery(c);
  const { ids } = await body(c, catalogueReferences);
  return c.json(
    catalogueReferenceProducts.parse(await publicService(c).references(ids)),
  );
});
cataloguePublicRoutes.post('/bag-stock', async (c) => {
  noQuery(c);
  const data = await body(c, bagStockDemands);
  const shortage = inventoryEnabled(c.env)
    ? required(
        queryResult(
          await requestClient(c.env).rpc(
            'catalogue_shared_stock_shortage',
            data,
          ),
        ),
      )
    : false;
  return c.json(bagStockResult.parse({ shortage }));
});
cataloguePublicRoutes.get('/products/:slug', async (c) => {
  noQuery(c);
  return c.json(
    publicCatalogueProduct.parse(
      await publicService(c).product(input(slug, c.req.param('slug'))),
    ),
  );
});
cataloguePublicRoutes.get('/collections', async (c) => {
  const q = query(c, cataloguePageQuery);
  return c.json(
    catalogueCollectionPage.parse(
      pagination<CatalogueOutput<typeof publicCatalogueCollection>>(
        await publicService(c).collections(q),
        q,
      ),
    ),
  );
});
cataloguePublicRoutes.get('/categories', async (c) => {
  const q = query(c, cataloguePageQuery);
  return c.json(
    catalogueCategoryPage.parse(
      pagination(await publicService(c).categories(q), q),
    ),
  );
});
cataloguePublicRoutes.get('/collections/:slug', async (c) => {
  noQuery(c);
  return c.json(
    publicCatalogueCollection.parse(
      await publicService(c).collection(input(slug, c.req.param('slug'))),
    ),
  );
});
cataloguePublicRoutes.get('/collections/:slug/products', async (c) => {
  const q = query(c, catalogueQuery);
  if (q.collectionId) throw new RepositoryError('invalid_input');
  const service = publicService(c);
  const collection = await service.collection(input(slug, c.req.param('slug')));
  return c.json(
    catalogueProductPage.parse(
      pagination(
        collection.informational
          ? []
          : await service.products({ ...q, collectionId: collection.id }),
        q,
      ),
    ),
  );
});
cataloguePublicRoutes.get('/featured', async (c) => {
  const q = query(c, cataloguePageQuery);
  return c.json(
    catalogueProductPage.parse(
      pagination(
        await publicService(c).products({ ...q, sort: 'display' }, true),
        q,
      ),
    ),
  );
});
cataloguePublicRoutes.get('/filters', async (c) => {
  const q = query(c, catalogueFacetQuery);
  return c.json(
    catalogueFacets.parse(
      await publicService(c).facets(q.afterPieces, q.limit),
    ),
  );
});

export const catalogueAdminRoutes = new Hono<Env>();
configure(catalogueAdminRoutes);
catalogueAdminRoutes.use('*', async (c, next) => {
  if (!staffEnvironment(c.env, c.req.url)) return c.notFound();
  await next();
});
const canRead = requireStaff('catalogue.read');
catalogueAdminRoutes.get('/product-summary', canRead, async (c) => {
  noQuery(c);
  return c.json(adminProductCounts.parse(await adminService(c).counts()));
});
catalogueAdminRoutes.get('/product-summaries', canRead, async (c) => {
  const q = query(c, adminProductListQuery);
  return c.json(
    adminProductSummaryPage.parse(
      pagination(await adminService(c).summaries(q), q),
    ),
  );
});
catalogueAdminRoutes.get(
  '/inventory/catalogue',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    const q = query(c, adminProductListQuery);
    return c.json(
      inventoryCataloguePage.parse(
        pagination(await adminService(c).summaries(q, true), q),
      ),
    );
  },
);
catalogueAdminRoutes.get(
  '/inventory/pools/:id',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    const target = input(id, c.req.param('id'));
    const db = privilegedClient(c.env);
    const [product, pool, variants, movements] = await Promise.all([
      db.from('products').select('name,status').eq('id', target).maybeSingle(),
      db
        .from('inventory_pools')
        .select('product_id,on_hand,low_stock_threshold,version,updated_at')
        .eq('product_id', target)
        .maybeSingle(),
      db
        .from('product_variants')
        .select('id,name,piece_count')
        .eq('product_id', target)
        .is('archived_at', null)
        .order('piece_count')
        .order('id')
        .limit(100),
      db
        .from('inventory_movements')
        .select('id,created_at,pool_operation,delta_on_hand,reason')
        .eq('pool_product_id', target)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(20),
    ]);
    return c.json(
      inventoryPoolDetail.parse({
        product: required(queryResult(product)),
        balance: queryResult(pool),
        variants: required(queryResult(variants)),
        movements: required(queryResult(movements)),
      }),
    );
  },
);
catalogueAdminRoutes.post(
  '/inventory/pools/:id',
  requireStaff('inventory.adjust'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    const values = await body(c, inventoryPoolCommand);
    const result = await privilegedClient(c.env).rpc('inventory_pool_command', {
      actor: c.get('verifiedUserId'),
      target: input(id, c.req.param('id')),
      operation: values.operation,
      quantity: 'quantity' in values ? values.quantity : -1,
      threshold: ('threshold' in values ? values.threshold : null) ?? -1,
      expected: 'version' in values ? values.version : -1,
      reason_text: values.reason,
      event: values.operationId,
      correlation: c.get('requestId'),
    });
    return c.json(inventoryPoolBalance.parse(required(queryResult(result))));
  },
);
const movementFields =
  'id,pool_product_id,created_at,actor_id,delta_on_hand,pool_operation,movement_type,reason,operation_notes,correlation_id,corrects_movement_id,receipt';
type MovementRow = Pick<
  import('@meloura/database').Database['public']['Tables']['inventory_movements']['Row'],
  | 'id'
  | 'pool_product_id'
  | 'created_at'
  | 'actor_id'
  | 'delta_on_hand'
  | 'pool_operation'
  | 'movement_type'
  | 'reason'
  | 'operation_notes'
  | 'correlation_id'
  | 'corrects_movement_id'
  | 'receipt'
>;
function movementReceipt(row: MovementRow, revealActor: boolean) {
  const { receipt, ...record } = row;
  const { on_hand } = inventoryPoolBalance.parse(receipt);
  return inventoryMovementRecord.parse({
    ...record,
    actor_id: revealActor ? row.actor_id : null,
    correlation_id: revealActor ? row.correlation_id : null,
    previous: on_hand - row.delta_on_hand,
    resulting: on_hand,
  });
}
async function canInspectActor(c: CatalogueContext) {
  const user = c.get('verifiedUserId');
  const staff = queryResult(
    await privilegedClient(c.env)
      .from('staff_members')
      .select('role')
      .eq('user_id', user)
      .eq('active', true)
      .maybeSingle()
      .overrideTypes<{ role: string }, { merge: false }>(),
  );
  return staff?.role === 'owner';
}
async function movements(c: CatalogueContext, exportMode = false) {
  const filter = query(c, inventoryMovementQuery);
  const revealActor = await canInspectActor(c);
  if (filter.actor && !revealActor) throw new RepositoryError('forbidden');
  const target = input(id, c.req.param('id'));
  let rows = privilegedClient(c.env)
    .from('inventory_movements')
    .select(movementFields)
    .eq('pool_product_id', target);
  if (filter.actor) rows = rows.eq('actor_id', filter.actor);
  if (filter.from) rows = rows.gte('created_at', filter.from + 'T00:00:00Z');
  if (filter.to) rows = rows.lte('created_at', filter.to + 'T23:59:59.999999Z');
  if (filter.type) {
    rows = ['open', 'add', 'reduce', 'threshold'].includes(filter.type)
      ? rows.is('movement_type', null).eq('pool_operation', filter.type)
      : rows.eq('movement_type', filter.type);
  }
  const limit = exportMode ? 500 : filter.limit;
  const ascending = filter.sort === 'oldest';
  const data = required(
    queryResult(
      await rows
        .order('created_at', { ascending })
        .order('id', { ascending })
        .range(filter.offset, filter.offset + limit),
    ),
  );
  return {
    items: data.slice(0, limit).map((row) => movementReceipt(row, revealActor)),
    nextOffset:
      data.length > limit && filter.offset + limit <= 10000
        ? filter.offset + limit
        : null,
  };
}
catalogueAdminRoutes.get(
  '/inventory/pools/:id/movements',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    return c.json(inventoryMovementPage.parse(await movements(c)));
  },
);
catalogueAdminRoutes.get(
  '/inventory/pools/:id/movements/:movementId',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    const row = required(
      queryResult(
        await privilegedClient(c.env)
          .from('inventory_movements')
          .select(movementFields)
          .eq('pool_product_id', input(id, c.req.param('id')))
          .eq('id', input(id, c.req.param('movementId')))
          .maybeSingle()
          .overrideTypes<MovementRow, { merge: false }>(),
      ),
    );
    return c.json(movementReceipt(row, await canInspectActor(c)));
  },
);
catalogueAdminRoutes.get(
  '/inventory/pools/:id/export',
  requireStaff('audit.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    const data = await movements(c, true);
    const csvCell = (value: string | number | null) => {
      const text = String(value ?? '');
      const safe =
        typeof value !== 'number' &&
        /^(?:[\s\uFEFF]*[=+@-]|[\t\r\n])/.test(text)
          ? "'" + text
          : text;
      return '"' + safe.replaceAll('"', '""') + '"';
    };
    const csv =
      [
        [
          'pool',
          'type',
          'unit',
          'delta',
          'previous',
          'resulting',
          'reason',
          'notes',
          'timestamp',
          'actor',
        ],
        ...data.items.map((row) => [
          row.pool_product_id,
          row.movement_type ?? row.pool_operation,
          'piece',
          row.delta_on_hand,
          row.previous,
          row.resulting,
          row.reason,
          row.operation_notes,
          row.created_at,
          row.actor_id,
        ]),
      ]
        .map((line) => line.map(csvCell).join(','))
        .join('\r\n') + '\r\n';
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header(
      'Content-Disposition',
      'attachment; filename="inventory-movements.csv"',
    );
    if (data.nextOffset !== null)
      c.header('X-Next-Offset', String(data.nextOffset));
    return c.body(csv);
  },
);
catalogueAdminRoutes.get(
  '/inventory/pools/:id/counts',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    const results = await privilegedClient(c.env)
      .from('inventory_counts')
      .select(
        'id,created_at,recorded,counted,balance_version,notes,movement_id',
      )
      .eq('pool_product_id', input(id, c.req.param('id')))
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .limit(20);
    return c.json(inventoryCountHistory.parse(required(queryResult(results))));
  },
);
catalogueAdminRoutes.get(
  '/inventory/pools/:id/summary',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    const filter = query(c, inventoryPeriodQuery);
    return c.json(
      inventoryPeriodSummary.parse(
        required(
          queryResult(
            await privilegedClient(c.env).rpc('inventory_period_summary', {
              target: input(id, c.req.param('id')),
              ...(filter.from ? { from_date: filter.from } : {}),
              ...(filter.to ? { to_date: filter.to } : {}),
            }),
          ),
        ),
      ),
    );
  },
);
catalogueAdminRoutes.get(
  '/inventory/pools/:id/integrity',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    return c.json(
      stockIntegrityReport.parse(
        required(
          queryResult(
            await privilegedClient(c.env).rpc('inventory_integrity', {
              target: input(id, c.req.param('id')),
            }),
          ),
        ),
      ),
    );
  },
);
catalogueAdminRoutes.post(
  '/inventory/pools/:id/operations',
  requireStaff('inventory.adjust'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    const command = await body(c, inventoryOperationalCommand);
    return c.json(
      inventoryOperationalReceipt.parse(
        required(
          queryResult(
            await privilegedClient(c.env).rpc('inventory_operational_command', {
              actor: c.get('verifiedUserId'),
              target: input(id, c.req.param('id')),
              command,
              correlation: c.get('requestId'),
            }),
          ),
        ),
      ),
    );
  },
);
const reservationFields =
  'id,status,created_at,expires_at,updated_at,reconciliation_required';
catalogueAdminRoutes.get(
  '/inventory/pools/:id/reservations',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    const filter = query(c, reservationListQuery);
    const target = input(id, c.req.param('id'));
    const db = privilegedClient(c.env);
    let list = db
      .from('stock_reservations')
      .select(
        `${reservationFields},match:stock_reservation_allocations!inner(pool_product_id)` as const,
      )
      .eq('match.pool_product_id', target)
      .not('checkout_scope', 'is', null);
    if (filter.status) list = list.eq('status', filter.status);
    if (filter.reservation) list = list.eq('id', filter.reservation);
    if (filter.from) list = list.gte('created_at', filter.from + 'T00:00:00Z');
    if (filter.to)
      list = list.lte('created_at', filter.to + 'T23:59:59.999999Z');
    if (filter.expiresBefore)
      list = list.lte('expires_at', filter.expiresBefore);
    const [rows, pool] = await Promise.all([
      list
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(filter.offset, filter.offset + filter.limit),
      db
        .from('inventory_pools')
        .select('on_hand,held_pieces')
        .eq('product_id', target)
        .maybeSingle(),
    ]);
    const data = required(queryResult(rows));
    const balance = required(queryResult(pool));
    const page = data.slice(0, filter.limit).map((row) => ({
      id: row.id,
      status: row.status,
      created_at: row.created_at,
      expires_at: row.expires_at,
      updated_at: row.updated_at,
      reconciliation_required: row.reconciliation_required,
    }));

    return c.json(
      reservationPage.parse({
        items: page,
        nextOffset:
          data.length > filter.limit && filter.offset + filter.limit <= 10000
            ? filter.offset + filter.limit
            : null,
        heldPieces: balance.held_pieces,
        availablePieces: balance.on_hand - balance.held_pieces,
      }),
    );
  },
);
catalogueAdminRoutes.get(
  '/inventory/reservations/:id',
  requireStaff('inventory.read'),
  async (c) => {
    if (!inventoryEnabled(c.env)) return c.notFound();
    noQuery(c);
    const result = await privilegedClient(c.env)
      .from('stock_reservations')
      .select(
        reservationFields +
          ',lines:stock_reservation_lines(product_id,variant_id,product_name,pack_pieces,pack_quantity,unit_paise,subtotal_paise,currency),allocations:stock_reservation_allocations(pool_product_id,pieces),events:stock_reservation_events(operation,reason,created_at)',
      )
      .eq('id', input(id, c.req.param('id')))
      .not('checkout_scope', 'is', null)
      .order('variant_id', { referencedTable: 'lines' })
      .order('pool_product_id', { referencedTable: 'allocations' })
      .order('created_at', { referencedTable: 'events' })
      .order('id', { referencedTable: 'events' })
      .limit(20, { referencedTable: 'lines' })
      .limit(20, { referencedTable: 'allocations' })
      .limit(100, { referencedTable: 'events' })
      .maybeSingle();
    return c.json(reservationDetail.parse(required(queryResult(result))));
  },
);
catalogueAdminRoutes.get('/products', canRead, async (c) => {
  const q = query(c, adminCatalogueQuery);
  return c.json(
    adminProductPage.parse(pagination(await adminService(c).products(q), q)),
  );
});
catalogueAdminRoutes.get('/products/:id', canRead, async (c) => {
  noQuery(c);
  return c.json(
    adminCatalogueProduct.parse(
      await adminService(c).product(input(id, c.req.param('id'))),
    ),
  );
});
catalogueAdminRoutes.get('/products/:id/variants', canRead, async (c) => {
  const q = query(c, adminPackQuery);
  return c.json(
    adminPackPage.parse(
      pagination(
        await adminService(c).variants(input(id, c.req.param('id')), q),
        q,
      ),
    ),
  );
});
catalogueAdminRoutes.get('/collections', canRead, async (c) => {
  const q = query(c, cataloguePageQuery);
  return c.json(
    adminCollectionPage.parse(
      pagination(await adminService(c).collections(q), q),
    ),
  );
});
catalogueAdminRoutes.get('/collections/:id', canRead, async (c) => {
  noQuery(c);
  return c.json(
    adminCatalogueCollection.parse(
      await adminService(c).collection(input(id, c.req.param('id'))),
    ),
  );
});
catalogueAdminRoutes.get('/collections/:id/products', canRead, async (c) => {
  const q = query(c, adminCatalogueQuery);
  if (q.collectionId) throw new RepositoryError('invalid_input');
  const service = adminService(c);
  const collection = await service.collection(input(id, c.req.param('id')));
  return c.json(
    adminProductPage.parse(
      pagination(
        await service.products({ ...q, collectionId: collection.id }),
        q,
      ),
    ),
  );
});

async function command(
  c: CatalogueContext,
  operation: string,
  args: Json,
  target: string = crypto.randomUUID(),
  status: 200 | 201 = 200,
) {
  if (c.env.APP_ENV !== 'development') throw new RepositoryError('forbidden');
  const saved = required(
    queryResult(
      await privilegedClient(c.env).rpc(
        operation.startsWith('variant_')
          ? 'catalogue_variant_command'
          : 'catalogue_command',
        {
          actor: c.get('verifiedUserId'),
          operation,
          args,
          target,
          correlation: c.get('requestId'),
        },
      ),
    ),
  );
  return c.json(catalogueWritten.parse({ id: saved }), status);
}
function write(
  method: 'post' | 'patch',
  path: string,
  permission: StaffPermission,
  operation: string,
  schema: Validator<Json>,
  target: 'id' | null,
  status: 200 | 201 = 200,
) {
  catalogueAdminRoutes[method](path, requireStaff(permission), async (c) => {
    noQuery(c);
    const key = target ? input(id, c.req.param(target)) : undefined;
    return command(c, operation, await body(c, schema), key, status);
  });
}
write(
  'post',
  '/products',
  'catalogue.write',
  'product_create',
  catalogueProductCreate,
  null,
  201,
);
write(
  'patch',
  '/products/:id',
  'catalogue.write',
  'product_update',
  catalogueProductUpdate,
  'id',
);
write(
  'post',
  '/products/:id/archive',
  'catalogue.publish',
  'product_archive',
  catalogueProductArchive,
  'id',
);
write(
  'post',
  '/products/:id/variants',
  'pricing.manage',
  'variant_create',
  catalogueVariantCreate,
  'id',
  201,
);
write(
  'patch',
  '/variants/:id',
  'pricing.manage',
  'variant_update',
  catalogueVariantUpdate,
  'id',
);
write(
  'post',
  '/variants/:id/archive',
  'pricing.manage',
  'variant_archive',
  catalogueVariantArchive,
  'id',
);
write(
  'post',
  '/collections',
  'collection.manage',
  'collection_create',
  catalogueCollectionCreate,
  null,
  201,
);
write(
  'patch',
  '/collections/:id',
  'collection.manage',
  'collection_update',
  catalogueCollectionUpdate,
  'id',
);
write(
  'post',
  '/collections/:id/archive',
  'collection.manage',
  'collection_archive',
  catalogueCollectionArchive,
  'id',
);

catalogueAdminRoutes.put(
  '/collections/:id/products/:productId',
  requireStaff('collection.manage'),
  async (c) => {
    noQuery(c);
    const collectionId = input(id, c.req.param('id'));
    const productId = input(id, c.req.param('productId'));
    const data = await body(c, catalogueMembershipSet);
    return command(c, 'membership_set', { collectionId, ...data }, productId);
  },
);
catalogueAdminRoutes.delete(
  '/collections/:id/products/:productId',
  requireStaff('collection.manage'),
  async (c) => {
    noQuery(c);
    const collectionId = input(id, c.req.param('id'));
    const productId = input(id, c.req.param('productId'));
    return command(c, 'membership_remove', { collectionId }, productId);
  },
);

const groups = '/merchandising/:kind';
const groupId = groups + '/:id';
const members = groupId + '/members';
const merchOptions = (c: CatalogueContext) => ({
  seo: merchandisingEnabled(c.env),
});
catalogueAdminRoutes.get(groups, canRead, async (c) => {
  const kind = input(merchKind, c.req.param('kind'));
  const page = query(c, merchQuery);
  return c.json(
    merchPage.parse(
      pagination(
        await merchGroups(privilegedClient(c.env), kind, page, merchOptions(c)),
        page,
      ),
    ),
  );
});
catalogueAdminRoutes.get(groupId, canRead, async (c) => {
  const kind = input(merchKind, c.req.param('kind'));
  const key = input(id, c.req.param('id'));
  const [row] = await merchGroups(
    privilegedClient(c.env),
    kind,
    { limit: 1, offset: 0 },
    { ...merchOptions(c), groupId: key },
  );
  return c.json(merchGroup.parse(required(row ?? null)));
});
catalogueAdminRoutes.get(members, canRead, async (c) => {
  const kind = input(merchKind, c.req.param('kind'));
  const key = input(id, c.req.param('id'));
  const page = query(c, merchQuery);
  const db = privilegedClient(c.env);
  const [row] = await merchGroups(
    db,
    kind,
    { limit: 1, offset: 0 },
    { groupId: key },
  );
  required(row ?? null);
  return c.json(
    merchProductPage.parse(
      pagination(await merchMembers(db, kind, key, page), page),
    ),
  );
});
const canMerchandise = requireStaff('collection.manage');
catalogueAdminRoutes.post(groups, canMerchandise, async (c) => {
  noQuery(c);
  const category = input(merchKind, c.req.param('kind')) === 'categories';
  const data = category
    ? await body(c, categoryCreate)
    : await body(c, merchCollectionCreate);
  return command(
    c,
    category ? 'category_create' : 'collection_create',
    data,
    undefined,
    201,
  );
});
catalogueAdminRoutes.patch(groupId, canMerchandise, async (c) => {
  noQuery(c);
  const category = input(merchKind, c.req.param('kind')) === 'categories';
  const data = category
    ? await body(c, categoryUpdate)
    : await body(c, merchCollectionUpdate);
  return command(
    c,
    category ? 'category_update' : 'collection_update',
    data,
    input(id, c.req.param('id')),
  );
});
catalogueAdminRoutes.post(groupId + '/archive', canMerchandise, async (c) => {
  noQuery(c);
  const category = input(merchKind, c.req.param('kind')) === 'categories';
  return command(
    c,
    category ? 'category_archive' : 'collection_archive',
    await body(c, merchUnlink),
    input(id, c.req.param('id')),
  );
});
catalogueAdminRoutes.put(members + '/:productId', canMerchandise, async (c) => {
  noQuery(c);
  const category = input(merchKind, c.req.param('kind')) === 'categories';
  const values = await body(c, merchMembership);
  const key = input(id, c.req.param('id'));
  return command(
    c,
    category ? 'category_membership_set' : 'membership_set',
    { ...values, [category ? 'categoryId' : 'collectionId']: key },
    input(id, c.req.param('productId')),
  );
});
catalogueAdminRoutes.post(
  members + '/:productId/remove',
  canMerchandise,
  async (c) => {
    noQuery(c);
    const category = input(merchKind, c.req.param('kind')) === 'categories';
    const values = await body(c, merchUnlink);
    const key = input(id, c.req.param('id'));
    return command(
      c,
      category ? 'category_membership_remove' : 'membership_remove',
      { ...values, [category ? 'categoryId' : 'collectionId']: key },
      input(id, c.req.param('productId')),
    );
  },
);

catalogueAdminRoutes.post(members, canMerchandise, async (c) => {
  noQuery(c);
  if (c.env.APP_ENV !== 'development') throw new RepositoryError('forbidden');
  const kind = input(merchKind, c.req.param('kind'));
  const key = input(id, c.req.param('id'));
  const args = await body(c, merchBatch);
  const saved = required(
    queryResult(
      await privilegedClient(c.env).rpc('catalogue_add_members', {
        actor: c.get('verifiedUserId'),
        target: key,
        kind,
        args,
        correlation: c.get('requestId'),
      }),
    ),
  );
  return c.json(catalogueWritten.parse({ id: saved }));
});

registerLifecycle(catalogueAdminRoutes);

function syncEnabled(env: Bindings) {
  return (
    env.APP_ENV === 'development' ||
    env.APP_ENV === 'test' ||
    env.CATALOGUE_SYNC === 'enabled'
  );
}
cataloguePublicRoutes.get('/revision', async (c) => {
  noQuery(c);
  if (!syncEnabled(c.env)) return c.notFound();
  const revision = catalogueRevision.parse(
    required(
      queryResult(await requestClient(c.env).rpc('catalogue_public_revision')),
    ),
  );
  const tag = revisionTag(revision);
  c.header('ETag', tag);
  if (c.req.header('If-None-Match') === tag) return c.body(null, 304);
  return c.json(revision);
});
catalogueAdminRoutes.get('/catalogue-revision', canRead, async (c) => {
  noQuery(c);
  if (!syncEnabled(c.env)) return c.notFound();
  c.header('Cache-Control', 'private, no-store');
  return c.json(
    catalogueRevision.parse(
      required(
        queryResult(
          await privilegedClient(c.env).rpc('catalogue_staff_revision'),
        ),
      ),
    ),
  );
});
