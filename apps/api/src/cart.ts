import { Hono } from 'hono';
import {
  cartCommand,
  checkoutCommand,
  checkoutSnapshot,
  guestCart,
  localOrder,
  orderCommand,
} from '@meloura/contracts';
import { type Bindings } from './env';
import { privilegedClient } from './privileged-database';
import { input, queryResult, RepositoryError } from './repositories/errors';
import { simulatedDelivery } from './checkout-delivery';
import { readBounded } from './media/png';

export const cartRoutes = new Hono<{
  Bindings: Bindings;
  Variables: { scope: string; requestId: string };
}>();
const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);
cartRoutes.use('*', async (c, next) => {
  const requestId = crypto.randomUUID();
  c.set('requestId', requestId);
  c.header('X-Request-Id', requestId);
  c.header('Cache-Control', 'private, no-store');
  if (
    !['development', 'test'].includes(c.env.APP_ENV ?? '') ||
    !loopback.has(new URL(c.req.url).hostname) ||
    !c.env.SUPABASE_URL ||
    !loopback.has(new URL(c.env.SUPABASE_URL).hostname)
  )
    return c.notFound();
  const credential = c.req
    .header('Authorization')
    ?.match(/^Bearer ([0-9a-f]{64})$/)?.[1];
  if (!credential)
    return c.json({ error: { code: 'UNAUTHORIZED', requestId } }, 401);
  if (new URL(c.req.url).search)
    return c.json({ error: { code: 'INVALID_INPUT', requestId } }, 400);
  const digest = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(credential),
  );
  c.set(
    'scope',
    Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join(''),
  );
  await next();
});
cartRoutes.onError((error, c) => {
  const code = error instanceof RepositoryError ? error.code : 'internal';
  const status =
    code === 'conflict'
      ? 409
      : code === 'check'
        ? 422
        : code === 'invalid_input' || code === 'unique'
          ? 400
          : code === 'not_found'
            ? 404
            : 503;
  return c.json(
    { error: { code: code.toUpperCase(), requestId: c.get('requestId') } },
    status,
  );
});
const read = async (env: Bindings, scope: string) =>
  guestCart.parse(
    queryResult(
      await privilegedClient(env).rpc('guest_cart_view', { scope_hash: scope }),
    ),
  );
cartRoutes.get('/', async (c) => c.json(await read(c.env, c.get('scope'))));
cartRoutes.post('/validate', async (c) =>
  c.json(await read(c.env, c.get('scope'))),
);
async function parseBody(c: {
  req: { raw: Request; header: (name: string) => string | undefined };
}) {
  if (
    c.req.header('Content-Type')?.split(';')[0]?.trim().toLowerCase() !==
    'application/json'
  )
    throw new RepositoryError('invalid_input');
  let payload: unknown;
  try {
    payload = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        await readBounded(c.req.raw.body, 4096),
      ),
    );
  } catch {
    throw new RepositoryError('invalid_input');
  }
  return payload;
}
cartRoutes.post('/commands', async (c) => {
  const command = input(cartCommand, await parseBody(c));
  return c.json(
    guestCart.parse(
      queryResult(
        await privilegedClient(c.env).rpc('guest_cart_command', {
          scope_hash: c.get('scope'),
          command,
        }),
      ),
    ),
  );
});

async function runCheckout(
  env: Bindings,
  scope: string,
  requestId: string,
  command: import('@meloura/database').Json,
) {
  return checkoutSnapshot.parse(
    queryResult(
      await privilegedClient(env).rpc('guest_checkout_command', {
        scope_hash: scope,
        correlation: requestId,
        command,
      }),
    ),
  );
}
cartRoutes.get('/checkout', async (c) =>
  c.json(
    await runCheckout(c.env, c.get('scope'), c.get('requestId'), {
      action: 'read',
    }),
  ),
);
cartRoutes.post('/checkout', async (c) => {
  const command = input(checkoutCommand, await parseBody(c));
  const delivery =
    command.action === 'quotes'
      ? await simulatedDelivery.quote(
          c.env.APP_ENV === 'test'
            ? c.env.CHECKOUT_DELIVERY_TEST_SCENARIO
            : undefined,
        )
      : undefined;
  if (delivery?.status === 'unavailable') throw new RepositoryError('internal');
  return c.json(
    await runCheckout(
      c.env,
      c.get('scope'),
      c.get('requestId'),
      delivery ? { ...command, options: delivery.options } : command,
    ),
  );
});

async function guestOrder(
  env: Bindings,
  scope: string,
  correlation: string,
  command: import('@meloura/database').Json,
) {
  return localOrder.nullable().parse(
    queryResult(
      await privilegedClient(env).rpc('guest_local_order', {
        scope_hash: scope,
        command,
        correlation,
      }),
    ),
  );
}
cartRoutes.get('/order', async (c) =>
  c.json(
    await guestOrder(c.env, c.get('scope'), c.get('requestId'), {
      action: 'read',
    }),
  ),
);
cartRoutes.get('/order/:id', async (c) =>
  c.json(
    await guestOrder(c.env, c.get('scope'), c.get('requestId'), {
      action: 'read',
      orderId: c.req.param('id'),
    }),
  ),
);
cartRoutes.post('/order', async (c) =>
  c.json(
    await guestOrder(
      c.env,
      c.get('scope'),
      c.get('requestId'),
      input(orderCommand, await parseBody(c)),
    ),
  ),
);
