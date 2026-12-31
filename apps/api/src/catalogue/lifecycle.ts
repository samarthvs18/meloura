import type { Hono } from 'hono';
import {
  id,
  lifecycleBulkInput,
  lifecycleBulkResult,
  lifecycleHistory,
  lifecycleInput,
  lifecycleKind,
  lifecycleReadiness,
  lifecycleSaved,
  variantLifecycle,
} from '@meloura/contracts';
import type { Tables } from '@meloura/database';
import type { Bindings } from '../env';
import { requireStaff } from '../authorization';
import { readBounded } from '../media/png';
import { privilegedClient } from '../privileged-database';
import {
  input,
  queryResult,
  required,
  RepositoryError,
} from '../repositories/errors';

type Env = {
  Bindings: Bindings;
  Variables: { verifiedUserId: string; requestId: string };
};
type VariantRow = Pick<
  Tables<'product_variants'>,
  | 'active'
  | 'sales_suspended'
  | 'updated_at'
  | 'fulfilment_type'
  | 'net_weight_g'
  | 'packaged_weight_g'
  | 'width_mm'
  | 'height_mm'
  | 'length_mm'
  | 'prep_minutes'
>;
type Kind = ReturnType<typeof lifecycleKind.parse>;
const manage = requireStaff('catalogue.publish');
const read = requireStaff('catalogue.read');
const manufacture = new Set([
  'activate',
  'deactivate',
  'suspend',
  'resume',
  'configure',
]);
const publish = new Set(['publish', 'unpublish', 'restore']);
async function payload(request: Request) {
  if (request.headers.get('Content-Type')?.split(';')[0] !== 'application/json')
    throw new RepositoryError('invalid_input');
  try {
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        await readBounded(request.body, 16384),
      ),
    ) as unknown;
  } catch {
    throw new RepositoryError('invalid_input');
  }
}
export function registerLifecycle(app: Hono<Env>) {
  const path = '/lifecycle/:kind/:id';
  app.get(path, read, async (c) => {
    const kind = input(lifecycleKind, c.req.param('kind'));
    const target = input(id, c.req.param('id'));
    const db = privilegedClient(c.env);
    if (kind === 'variants') {
      const v = required<VariantRow>(
        queryResult<VariantRow>(
          await db
            .from('product_variants')
            .select(
              'active,sales_suspended,updated_at,fulfilment_type,net_weight_g,packaged_weight_g,width_mm,height_mm,length_mm,prep_minutes',
            )
            .eq('id', target)
            .maybeSingle(),
        ),
      );
      return c.json(
        variantLifecycle.parse({
          active: v.active,
          suspended: v.sales_suspended,
          updatedAt: v.updated_at,
          fulfilment: v.fulfilment_type,
          netWeight: v.net_weight_g,
          packagedWeight: v.packaged_weight_g,
          width: v.width_mm,
          height: v.height_mm,
          length: v.length_mm,
          prepMinutes: v.prep_minutes,
        }),
      );
    }
    return c.json(
      lifecycleReadiness.parse(
        required(
          queryResult(await db.rpc('catalogue_readiness', { kind, target })),
        ),
      ),
    );
  });
  app.get(path + '/history', manage, async (c) => {
    const kind = input(lifecycleKind, c.req.param('kind'));
    const target = input(id, c.req.param('id'));
    const entity = kind === 'categories' ? 'category' : kind.slice(0, -1);
    const rows = required(
      queryResult(
        await privilegedClient(c.env)
          .from('audit_logs')
          .select('action,created_at,actor_id,request_id')
          .eq('entity_type', entity)
          .eq('entity_id', target)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .limit(30),
      ),
    );
    return c.json(
      lifecycleHistory.parse(
        rows.map((r) => ({
          action: r.action,
          createdAt: r.created_at,
          actorId: r.actor_id,
          requestId: r.request_id,
        })),
      ),
    );
  });
  app.post('/lifecycle/bulk', manage, async (c) => {
    if (c.env.APP_ENV !== 'development') throw new RepositoryError('forbidden');
    const { operation, items } = input(
      lifecycleBulkInput,
      await payload(c.req.raw),
    );
    const db = privilegedClient(c.env);
    const results = [];
    for (const item of items) {
      try {
        required(
          queryResult(
            await db.rpc('catalogue_lifecycle_command', {
              actor: c.get('verifiedUserId'),
              kind: 'products',
              target: item.id,
              operation,
              args: { version: item.version },
              correlation: c.get('requestId'),
            }),
          ),
        );
        results.push({ id: item.id, ok: true });
      } catch (error) {
        results.push({
          id: item.id,
          ok: false,
          code: error instanceof RepositoryError ? error.code : 'internal',
        });
      }
    }
    return c.json(lifecycleBulkResult.parse(results));
  });
  app.post(path, manage, async (c) => {
    if (c.env.APP_ENV !== 'development') throw new RepositoryError('forbidden');
    const kind: Kind = input(lifecycleKind, c.req.param('kind'));
    const target = input(id, c.req.param('id'));
    const { operation, ...args } = input(
      lifecycleInput,
      await payload(c.req.raw),
    );
    const permitted =
      kind === 'variants'
        ? manufacture.has(operation)
        : publish.has(operation) ||
          (kind === 'products' &&
            ['suspend', 'resume', 'channels'].includes(operation));
    if (
      !permitted ||
      (kind === 'products' ? !args.version : !args.updatedAt) ||
      (operation === 'channels' &&
        (args.localEnabled === undefined ||
          args.nationalEnabled === undefined)) ||
      (operation === 'publish' && !args.confirmed)
    )
      throw new RepositoryError('invalid_input');
    return c.json(
      lifecycleSaved.parse(
        required(
          queryResult(
            await privilegedClient(c.env).rpc('catalogue_lifecycle_command', {
              actor: c.get('verifiedUserId'),
              kind,
              target,
              operation,
              args,
              correlation: c.get('requestId'),
            }),
          ),
        ),
      ),
    );
  });
}
