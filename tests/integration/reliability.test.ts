import { afterEach, expect, it, vi } from 'vitest';
import app from '../../apps/api/src/index';
import { NextRequest } from '../../apps/storefront/test-support/request';
import { GET, POST } from '../../apps/storefront/src/app/api/cart/route';
import {
  cartView,
  sharedStockWarning,
  legacySelections,
  buildCommand,
  writeServerCart,
  readServerCart,
} from '../../apps/storefront/src/product/server-cart';
import { guestCart } from '../../packages/contracts/src/cart';
afterEach(() => vi.unstubAllGlobals());
const id = () => crypto.randomUUID();
const origin = 'http://localhost:3000';
const cartPath = origin + '/api/cart';
const cookie = '__Host-meloura-cart=' + 'b'.repeat(64);
it('rejects malformed guest mutations before forwarding or replacing an existing proof', async () => {
  const transport = vi.fn();
  vi.stubGlobal('fetch', transport);
  for (const body of [
    undefined,
    '{',
    'x'.repeat(4097),
    '{}',
    JSON.stringify({
      ...buildCommand(null, { action: 'clear' }),
      guestId: id(),
    }),
  ]) {
    const res = await POST(
      new NextRequest(cartPath, {
        method: 'POST',
        headers: { origin, cookie, 'content-type': 'application/json' },
        body,
      }),
    );
    expect(res.status).toBe(400);
    expect(res.headers.has('set-cookie')).toBe(false);
  }
  expect(transport).not.toHaveBeenCalled();
});
it('preserves guest conflicts and hides internal errors without cache or proof rotation', async () => {
  for (const [status, error] of [
    [400, 'INVALID_CART'],
    [409, 'CART_CHANGED'],
    [422, 'CART_INELIGIBLE'],
    [500, 'CART_UNAVAILABLE'],
  ] as const) {
    vi.stubGlobal('fetch', async () =>
      Response.json({ internal: 'private' }, { status }),
    );
    for (const response of [
      await GET(new NextRequest(cartPath, { headers: { cookie } })),
      await POST(
        new NextRequest(cartPath, {
          method: 'POST',
          headers: { origin, cookie, 'content-type': 'application/json' },
          body: JSON.stringify(buildCommand(null, { action: 'clear' })),
        }),
      ),
    ]) {
      expect(response.status).toBe(status === 500 ? 503 : status);
      expect(response.headers.get('cache-control')).toContain('no-store');
      expect(response.headers.has('set-cookie')).toBe(false);
      expect(await response.json()).toEqual({ error });
    }
  }
});
it('retains unavailable lines and requires re-acknowledgement of prices, shortage and overflow', () => {
  const item = {
    variantId: id(),
    productId: null,
    imageAssetId: null,
    name: null,
    slug: null,
    quantity: 1,
    pieces: 2,
    pricePaise: null,
    acknowledgedPaise: null,
    available: false,
  };
  const cart = guestCart.parse({
    id: id(),
    version: 3,
    expiresAt: new Date().toISOString(),
    currency: 'INR',
    items: [
      item,
      { ...item, variantId: id(), pricePaise: 200 },
      { ...item, variantId: id(), pricePaise: 300, acknowledgedPaise: 200 },
    ],
    packCount: 3,
    pieceCount: 6,
    subtotalPaise: null,
    shortage: true,
    review: '',
    ready: false,
  });
  const view = cartView(cart);
  expect(view.lines[0]).toMatchObject({
    unavailable: true,
    missingPrice: true,
  });
  expect(view.warnings).toHaveLength(5);
  expect(view.warnings).toContain(sharedStockWarning);
  expect(view.authoritative).toMatchObject({ ready: false, merchandise: null });
  expect(buildCommand(cart, { action: 'clear' })).toMatchObject({
    cartId: cart!.id,
    version: 3,
  });
  expect(cartView(null).authoritative?.ready).toBe(false);
});
it('rejects an entire legacy import with duplicate, oversized or malformed lines', () => {
  const row = { variantId: id(), quantity: 1 };
  for (const lines of [
    [row, row],
    [row, null],
    [{ ...row, quantity: 100 }],
    [{ ...row, quantity: 0 }],
    [{ ...row, quantity: 1.5 }],
    Array(21).fill(row),
    [{}],
  ]) {
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(lines) });
    expect(legacySelections()).toEqual({ exists: true, entries: [] });
  }
  vi.stubGlobal('localStorage', {
    getItem: () => JSON.stringify({ version: 2, lines: [row] }),
  });
  expect(legacySelections().entries).toEqual([row]);
});
it('coalesces guest initialization and signals other tabs only on successful writes', async () => {
  const setItem = vi.fn();
  vi.stubGlobal('localStorage', { setItem });
  vi.stubGlobal('navigator', {});
  const transport = vi.fn(async () => Response.json(null));
  vi.stubGlobal('fetch', transport);
  await Promise.all([readServerCart(), readServerCart()]);
  expect(transport).toHaveBeenCalledTimes(1);
  const cmd = buildCommand(null, { action: 'clear' });
  transport.mockResolvedValueOnce(Response.json({}, { status: 409 }));
  await expect(writeServerCart(cmd)).rejects.toMatchObject({ status: 409 });
  expect(setItem).not.toHaveBeenCalled();
  await writeServerCart(cmd);
  expect(setItem).toHaveBeenCalledOnce();
});
const env = {
  APP_ENV: 'test',
  ALLOWED_ORIGINS: origin,
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  SUPABASE_SECRET_KEY: 'sb_secret_fixture',
};
function privileged(backend: (req: Request) => Response) {
  const user = {
    id: id(),
    factors: [{ factor_type: 'totp', status: 'verified' }],
  };
  vi.stubGlobal(
    'fetch',
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = new Request(input, init);
      if (req.url.endsWith('/auth/v1/user')) return Response.json(user);
      if (req.url.endsWith('/rpc/staff_has_permission'))
        return Response.json(true);
      return backend(req);
    },
  );
  return (path: string, body?: string) =>
    app.request(
      'http://localhost:8787/v1/admin/orders' + path,
      {
        headers: { authorization: 'Bearer synthetic' },
        method: body ? 'POST' : 'GET',
        body,
      },
      env,
    );
}
it('denies revoked cancellation even after middleware approval and rejects mismatched targets', async () => {
  const backend = vi.fn(() =>
    Response.json({ code: '42501', message: 'private' }, { status: 403 }),
  );
  const request = privileged(backend);
  const orderId = id();
  const command = JSON.stringify({ orderId, operationId: id(), version: 1 });
  for (const body of [command, '{', 'x'.repeat(1025)])
    expect((await request('/' + id() + '/cancel', body)).status).toBe(400);
  expect(backend).not.toHaveBeenCalled();
  const denied = await request('/' + orderId + '/cancel', command);
  expect(denied.status).toBe(403);
  expect(await denied.json()).toEqual({
    error: { code: 'FORBIDDEN', requestId: expect.any(String) },
  });
});
it('bounds staff order search to simulated orders and exact allowed filters', async () => {
  const queries: URL[] = [];
  const request = privileged((req) => {
    queries.push(new URL(req.url));
    return Response.json([]);
  });
  expect((await request('?offset=-1')).status).toBe(400);
  expect((await request('?reference=%25')).status).toBe(400);
  expect(
    (
      await request(
        '?reference=QA-1&delivery=local&status=draft&direction=oldest&offset=20',
      )
    ).status,
  ).toBe(200);
  expect(queries).toHaveLength(1);
  expect(Object.fromEntries(queries[0].searchParams)).toMatchObject({
    simulated: 'eq.true',
    delivery_method: 'eq.local',
    status: 'eq.draft',
    public_ref: 'ilike.QA-1%',
    offset: '20',
    limit: '20',
    order: 'created_at.asc,id.asc',
  });
});
it('keeps loopback commerce disconnected from a remote database or public host', async () => {
  const transport = vi.fn();
  vi.stubGlobal('fetch', transport);
  for (const path of ['/cart', '/admin/orders']) {
    for (const [host, database] of [
      ['localhost', 'https://example.test'],
      ['example.test', env.SUPABASE_URL],
    ]) {
      const result = await app.request(
        'http://' + host + '/v1' + path,
        {},
        { ...env, SUPABASE_URL: database },
      );
      if (host === 'localhost') {
        expect(result.status).toBe(503);
        expect(await result.json()).toMatchObject({
          variables: ['SUPABASE_URL'],
        });
      } else {
        expect(result.status).toBe(404);
        expect(result.headers.get('cache-control')).toContain('no-store');
      }
    }
  }
  expect(transport).not.toHaveBeenCalled();
});
it('distinguishes missing carts and duplicate inputs from dependency failure', async () => {
  for (const [code, status] of [
    ['P0002', 404],
    ['23505', 400],
    ['PGRST002', 503],
  ] as const) {
    vi.stubGlobal('fetch', async () =>
      Response.json({ code, message: 'private' }, { status: 400 }),
    );
    const result = await app.request(
      'http://localhost/v1/cart',
      { headers: { authorization: 'Bearer ' + 'a'.repeat(64) } },
      env,
    );
    expect(result.status).toBe(status);
    expect(await result.text()).not.toContain('private');
  }
});
it('keeps simulated destination options independent and never reuses a changed quote', async () => {
  const { simulatedDelivery } =
    await import('../../apps/api/src/checkout-delivery');
  expect(await simulatedDelivery.quote('none')).toEqual({
    status: 'available',
    options: [],
  });
  for (const method of ['local', 'domestic']) {
    expect(await simulatedDelivery.quote(method)).toMatchObject({
      options: [{ method }],
    });
  }
  const changed = await simulatedDelivery.quote('changed');
  const normal = await simulatedDelivery.quote(undefined);
  if (changed.status !== 'available' || normal.status !== 'available')
    throw Error('Missing synthetic options');
  expect(changed.options[0].chargePaise).toBe(
    normal.options[0].chargePaise + 100,
  );
  expect(changed.options[1]).toEqual(normal.options[1]);
});
it('distinguishes missing order records from a failed read', async () => {
  expect((await privileged(() => Response.json(null))('/' + id())).status).toBe(
    404,
  );
  const res = await privileged(() =>
    Response.json({ code: 'PGRST002', message: 'private' }, { status: 503 }),
  )('/' + id());
  expect(res.status).toBe(503);
  expect(await res.text()).not.toContain('private');
});
it('keeps processor health private on nonlocal hosts and surfaces failed backlog reads', async () => {
  const backend = vi.fn((req: Request) =>
    req.url.endsWith('/rpc/reservation_processor_backlog')
      ? Response.json({ code: 'PGRST002', message: 'private' }, { status: 503 })
      : Response.json([]),
  );
  privileged(backend);
  const health = (host: string) =>
    app.request(
      'http://' + host + '/v1/admin/reservation-processor',
      { headers: { authorization: 'Bearer synthetic' } },
      env,
    );
  expect((await health('example.test')).status).toBe(404);
  expect(backend).not.toHaveBeenCalled();
  const down = await health('localhost');
  expect(down.status).toBe(503);
  expect(await down.json()).toEqual({
    error: {
      code: 'PROCESSOR_STATUS_UNAVAILABLE',
      requestId: expect.any(String),
    },
  });
});
it('does not expose malformed privileged results as orders or carts', async () => {
  const request = privileged(() => Response.json({ private: 'unexpected' }));
  const result = await request('');
  expect(result.status).toBe(503);
  expect(await result.json()).toEqual({
    error: { code: 'INTERNAL', requestId: expect.any(String) },
  });
  const cart = await app.request(
    'http://localhost/v1/cart',
    { headers: { authorization: 'Bearer ' + 'a'.repeat(64) } },
    env,
  );
  expect(cart.status).toBe(503);
  expect(await cart.json()).toEqual({
    error: { code: 'INTERNAL', requestId: expect.any(String) },
  });
});
it('blocks access before permission lookup when verified identity has no TOTP enrollment', async () => {
  const transport = vi.fn(async () => Response.json({ id: id(), factors: [] }));
  vi.stubGlobal('fetch', transport);
  const res = await app.request(
    'http://localhost/v1/admin/orders',
    { headers: { authorization: 'Bearer synthetic' } },
    env,
  );
  expect(res.status).toBe(403);
  expect(transport).toHaveBeenCalledOnce();
});
