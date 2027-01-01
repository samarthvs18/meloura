import { Hono } from 'hono';
import {
  localOrder,
  localOrderPage,
  localOrderCounts,
  orderCancel,
  orderFilters,
} from '@meloura/contracts';
import { requireStaff } from './authorization';
import { type Bindings } from './env';
import { privilegedClient } from './privileged-database';
import { input, queryResult, RepositoryError } from './repositories/errors';
import { readBounded } from './media/png';

export const adminOrderRoutes = new Hono<{
  Bindings: Bindings;
  Variables: { requestId: string; verifiedUserId: string };
}>();
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
adminOrderRoutes.use('*', async (c, next) => {
  c.header('Cache-Control', 'private, no-store');
  if (
    !['development', 'test'].includes(c.env.APP_ENV ?? '') ||
    !loopback.has(new URL(c.req.url).hostname) ||
    !c.env.SUPABASE_URL ||
    !loopback.has(new URL(c.env.SUPABASE_URL).hostname)
  )
    return c.notFound();
  await next();
});
adminOrderRoutes.onError((error, c) => {
  const code = error instanceof RepositoryError ? error.code : 'internal';
  return c.json(
    { error: { code: code.toUpperCase(), requestId: c.get('requestId') } },
    code === 'forbidden'
      ? 403
      : code === 'invalid_input'
        ? 400
        : code === 'not_found'
          ? 404
          : code === 'conflict'
            ? 409
            : 503,
  );
});
adminOrderRoutes.get('/', requireStaff('order.read'), async (c) => {
  const filter = input(orderFilters, c.req.query());
  let query = privilegedClient(c.env)
    .from('orders')
    .select(
      'id,public_ref,status,version,created_at,subtotal_paise,delivery_method',
    )
    .eq('simulated', true)
    .order('created_at', { ascending: filter.direction === 'oldest' })
    .order('id', { ascending: filter.direction === 'oldest' })
    .range(filter.offset, filter.offset + 19);
  if (filter.reference)
    query = query.ilike('public_ref', filter.reference + '%');
  if (filter.status) query = query.eq('status', filter.status);
  if (filter.delivery) query = query.eq('delivery_method', filter.delivery);
  return c.json(localOrderPage.parse(queryResult(await query)));
});
adminOrderRoutes.get('/summary', requireStaff('order.read'), async (c) => {
  const db = privilegedClient(c.env);
  const states = ['draft', 'cancelled', 'expired', 'exception'] as const;
  const counts = await Promise.all(
    states.map(async (status) => {
      const result = await db
        .from('orders')
        .select('id', { head: true, count: 'exact' })
        .eq('simulated', true)
        .eq('status', status);
      queryResult(result);
      return [status, result.count] as const;
    }),
  );
  return c.json(localOrderCounts.parse(Object.fromEntries(counts)));
});
adminOrderRoutes.get('/:id', requireStaff('order.read'), async (c) => {
  const order = queryResult(
    await privilegedClient(c.env).rpc('local_order_view', {
      target: input(orderCancel.shape.orderId, c.req.param('id')),
      private_details: false,
    }),
  );
  if (!order) throw new RepositoryError('not_found');
  return c.json(localOrder.parse(order));
});
adminOrderRoutes.post(
  '/:id/cancel',
  requireStaff('order.cancel'),
  async (c) => {
    let body;
    try {
      body = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          await readBounded(c.req.raw.body, 1024),
        ),
      );
    } catch {
      throw new RepositoryError('invalid_input');
    }
    const command = input(orderCancel, body);
    if (command.orderId !== c.req.param('id'))
      throw new RepositoryError('invalid_input');
    return c.json(
      localOrder.parse(
        queryResult(
          await privilegedClient(c.env).rpc('local_order_cancel', {
            target: command.orderId,
            expected_version: command.version,
            operation: command.operationId,
            actor: c.get('verifiedUserId'),
            correlation: c.get('requestId'),
          }),
        ),
      ),
    );
  },
);
