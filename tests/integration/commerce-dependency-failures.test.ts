import { afterEach, expect, it, vi } from 'vitest';
import app from '../../apps/api/src/index';
import { runReservationProcessor } from '../../apps/api/src/reservation-processor';

const env = {
  APP_ENV: 'test',
  ALLOWED_ORIGINS: 'http://localhost:5173',
  SUPABASE_URL: 'http://127.0.0.1:54321',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  SUPABASE_SECRET_KEY: 'sb_secret_fixture',
  RESERVATION_PROCESSOR_MODE: 'local',
};
afterEach(() => vi.unstubAllGlobals());
const failure = (code: string, status: number) =>
  Response.json({ code, message: 'private diagnostic marker' }, { status });
it('reuses the batch ID on serialization retry and stops after successful recovery', async () => {
  const id = crypto.randomUUID();
  const stamp = new Date().toISOString();
  const received: unknown[] = [];
  vi.stubGlobal(
    'fetch',
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      received.push(await request.json());
      return received.length === 1
        ? failure('40001', 409)
        : Response.json({
            id,
            started_at: stamp,
            finished_at: stamp,
            busy: false,
            examined: 1,
            released: 1,
            flagged: 0,
            failed: 0,
          });
    },
  );
  const result = await runReservationProcessor(env, id);
  expect(result).toMatchObject({ id, released: 1 });
  expect(received).toEqual(Array(2).fill({ run_id: id, batch_size: 10 }));
});
it('does not retry denied expiry writes', async () => {
  const transport = vi.fn(async () => failure('42501', 403));
  vi.stubGlobal('fetch', transport);
  await expect(
    runReservationProcessor(env, crypto.randomUUID()),
  ).rejects.toThrow('Reservation processor batch did not complete');
  expect(transport).toHaveBeenCalledTimes(1);
});
it('caps repeated processor conflicts at three attempts', async () => {
  const transport = vi.fn(async () => failure('40P01', 409));
  vi.stubGlobal('fetch', transport);
  await expect(
    runReservationProcessor(env, crypto.randomUUID()),
  ).rejects.toThrow('Reservation processor batch did not complete');
  expect(transport).toHaveBeenCalledTimes(3);
});
it('returns a private outage response when the permission RPC is unavailable', async () => {
  const user = {
    id: crypto.randomUUID(),
    factors: [{ factor_type: 'totp', status: 'verified' }],
  };
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) =>
    new URL(
      input instanceof Request ? input.url : String(input),
    ).pathname.endsWith('/auth/v1/user')
      ? Response.json(user)
      : failure('PGRST002', 503),
  );
  const result = await app.request(
    'http://localhost:8787/v1/admin/orders',
    { headers: { authorization: 'Bearer synthetic-token' } },
    env,
  );
  expect(result.status).toBe(503);
  expect(result.headers.get('cache-control')).toContain('no-store');
  expect(await result.json()).toEqual({
    error: { code: 'AUTH_UNAVAILABLE', requestId: expect.any(String) },
  });
});
it('does not persist a simulated quote when delivery is unavailable', async () => {
  const transport = vi.fn(async () => failure('unexpected', 500));
  vi.stubGlobal('fetch', transport);
  const result = await app.request(
    'http://localhost:8787/v1/cart/checkout',
    {
      method: 'POST',
      headers: {
        authorization: 'Bearer ' + 'b'.repeat(64),
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        action: 'quotes',
        checkoutId: crypto.randomUUID(),
        operationId: crypto.randomUUID(),
        version: 1,
      }),
    },
    { ...env, CHECKOUT_DELIVERY_TEST_SCENARIO: 'unavailable' },
  );
  expect(result.status).toBe(503);
  expect(transport).not.toHaveBeenCalled();
});
