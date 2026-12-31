import { it, expect } from 'vitest';
import { validateBindings } from '../../apps/api/src/env';
import app from '../../apps/api/src/index';
import { runReservationProcessor } from '../../apps/api/src/reservation-processor';
import { safePaise, queryResult } from '../../apps/api/src/repositories/errors';
import * as cart from '../../apps/storefront/src/app/api/cart/route';
import * as checkout from '../../apps/storefront/src/app/api/checkout/route';
import * as order from '../../apps/storefront/src/app/api/order/route';
import { NextRequest } from '../../apps/storefront/test-support/request';
const prod = {
  APP_ENV: 'production',
  ALLOWED_ORIGINS: 'https://admin.example.test',
};
const stage = 'https://emnutbzxelwmbqpbyfep.supabase.co';
const origin = 'http://localhost:3000';
it('fails closed on absent production bindings and rejects staging reuse', () => {
  expect(validateBindings(prod)).toEqual([
    'SUPABASE_URL',
    'SUPABASE_PUBLISHABLE_KEY',
    'SUPABASE_SECRET_KEY',
  ]);
  expect(
    validateBindings({
      ...prod,
      SUPABASE_URL: stage,
      RESERVATION_PROCESSOR_MODE: 'local',
      CHECKOUT_DELIVERY_TEST_SCENARIO: 'local',
    }),
  ).toEqual(
    expect.arrayContaining([
      'SUPABASE_URL',
      'RESERVATION_PROCESSOR_MODE',
      'CHECKOUT_DELIVERY_TEST_SCENARIO',
    ]),
  );
  expect(
    validateBindings({
      ...prod,
      APP_ENV: 'staging',
      SUPABASE_URL: 'https://wrong.example.test',
    }),
  ).toContain('SUPABASE_URL');
});
it('keeps simulated orders and reservation processing off hosted targets', async () => {
  const env = { ...prod, APP_ENV: 'staging', SUPABASE_URL: stage };
  for (const path of ['checkout', 'order']) {
    const response = await app.request(
      'https://example.test/v1/cart/' + path,
      { method: 'POST' },
      env,
    );
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toContain('no-store');
  }
  expect(
    await runReservationProcessor(
      { ...env, RESERVATION_PROCESSOR_MODE: 'local' },
      crypto.randomUUID(),
    ),
  ).toBeUndefined();
});
it('rejects an unsafe expiry batch before creating a privileged client', async () => {
  for (const batch of ['0', '26', '1.1', 'NaN'])
    await expect(
      runReservationProcessor(
        {
          APP_ENV: 'test',
          ALLOWED_ORIGINS: origin,
          SUPABASE_URL: 'http://localhost:54321',
          RESERVATION_PROCESSOR_MODE: 'local',
          RESERVATION_PROCESSOR_BATCH: batch,
        },
        crypto.randomUUID(),
      ),
    ).rejects.toThrow('Invalid reservation processor batch');
});
it('keeps per-session guest proof private and renews it after cookie loss', async () => {
  const read = () => cart.GET(new NextRequest(origin + '/api/cart'));
  const a = await read(),
    b = await read();
  expect(await a.json()).toBeNull();
  const cookie = a.cookies.get('__Host-meloura-cart')!;
  expect(cookie).toMatchObject({
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 2592000,
  });
  expect(cookie.value === b.cookies.get(cookie.name)?.value).toBe(false);
  expect(a.headers.get('vary')).toContain('Cookie');
  expect(a.headers.get('cache-control')).toContain('no-store');
});
for (const [name, route] of Object.entries({ cart, checkout, order })) {
  it(
    name + ' enforces origin, missing session and body boundaries',
    async () => {
      const post = (
        from: string,
        token: string,
        body: string,
        type = 'application/json',
      ) =>
        route.POST(
          new NextRequest(origin + '/api/' + name, {
            method: 'POST',
            headers: {
              origin: from,
              cookie: '__Host-meloura-cart=' + token,
              'content-type': type,
            },
            body,
          }),
        );
      const proof = 'a'.repeat(64);
      expect(
        (await post('https://other.example.test', proof, '{}')).status,
      ).toBe(403);
      expect((await post(origin, 'expired', '{}')).status).toBe(
        name === 'cart' ? 409 : 401,
      );
      for (const [body, type] of [
        ['{}', 'text/plain'],
        ['{', 'application/json'],
        ['x'.repeat(4097), 'application/json'],
        ['{}', 'application/json'],
      ]) {
        const response = await post(origin, proof, body, type);
        expect(response.status).toBe(400);
        expect(response.headers.get('cache-control')).toBe('private, no-store');
        expect(await response.text()).not.toContain(proof);
      }
      if (name !== 'cart')
        expect(
          (
            await route.GET(
              new NextRequest('https://shop.example.test/api/' + name),
            )
          ).status,
        ).toBe(404);
    },
  );
}
it('rejects invalid integer amounts without rounding and preserves zero', () => {
  expect(safePaise(0)).toBe(0);
  for (const n of [-1, 0.01, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])
    expect(() => safePaise(n)).toThrow('internal');
});
it('distinguishes retryable database failures from denied operations', () => {
  for (const [code, expected] of [
    ['40001', 'conflict'],
    ['40P01', 'conflict'],
    ['42501', 'forbidden'],
    ['23514', 'check'],
    ['PGRST002', 'unavailable'],
  ])
    expect(() =>
      queryResult({ error: { code }, status: 500, data: null }),
    ).toThrow(expected);
});

it('rejects malformed cart commands before accessing storage and redacts the proof', async () => {
  const env = {
    APP_ENV: 'test',
    SUPABASE_URL: 'http://localhost:54321',
    ALLOWED_ORIGINS: origin,
  };
  const proof = 'b'.repeat(64);
  for (const [suffix, token, type, body, status] of [
    ['', '', 'application/json', '{}', 401],
    ['?unexpected=true', proof, 'application/json', '{}', 400],
    ['', proof, 'text/plain', '{}', 400],
    ['', proof, 'application/json', '{', 400],
    ['', proof, 'application/json', 'x'.repeat(4097), 400],
  ] as const) {
    const result = await app.request(
      'http://localhost:8787/v1/cart/commands' + suffix,
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': type },
        body,
      },
      env,
    );
    expect(result.status).toBe(status);
    expect(result.headers.get('cache-control')).toContain('no-store');
    expect(await result.text()).not.toContain(proof);
  }
});
