import { it, expect, vi, afterEach } from 'vitest';
import { edge, validStage } from '../../packages/config/staging';
import { validateStageBuild } from '../../packages/config/public-env';
import stage from '../../apps/api/src/staging';
import adminEntry from '../../apps/admin/staging';
import { apiClient } from '../../packages/api-client/src/index';
import { healthResponse } from '../../packages/contracts/src/index';
import normal from '../../apps/api/src/worker';
const config = {
  APP_ENV: 'staging',
  STAGING_CAPABILITY: 'read-only',
  STAGING_ADMIN_ORIGIN: 'https://admin.example.test',
  STAGING_STOREFRONT_ORIGIN: 'https://shop.example.test',
  STAGING_API_ORIGIN: 'https://api.example.test',
  ACCESS_ADMIN_AUD: 'a'.repeat(64),
  ACCESS_STOREFRONT_AUD: 'b'.repeat(64),
  ACCESS_ISSUER: 'https://synthetic.cloudflareaccess.com',
  ALLOWED_ORIGINS: 'https://shop.example.test,https://admin.example.test',
  SUPABASE_URL: 'https://emnutbzxelwmbqpbyfep.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  SUPABASE_SECRET_KEY: 'sb_secret_fixture',
  EMAIL_MODE: 'mock',
  SHIPPING_MODE: 'mock',
  PAYMENT_MODE: 'mock',
};
afterEach(() => vi.unstubAllGlobals());
it('rejects ambiguous staging capability, identity and frontend targets', () => {
  expect(validStage(config)).toBe(true);
  for (const patch of [
    { APP_ENV: 'production' },
    { ACCESS_ADMIN_AUD: config.ACCESS_STOREFRONT_AUD },
    { STAGING_CAPABILITY: 'enabled' },
    { ACCESS_ISSUER: 'https://wrong.example.test' },
    { STAGING_API_ORIGIN: config.STAGING_ADMIN_ORIGIN },
  ])
    expect(validStage({ ...config, ...patch })).toBe(false);
  const origin = config.STAGING_ADMIN_ORIGIN;
  expect(() =>
    validateStageBuild(
      'read-only',
      origin,
      origin,
      config.SUPABASE_URL,
      config.SUPABASE_PUBLISHABLE_KEY,
    ),
  ).not.toThrow();
  expect(() =>
    validateStageBuild(
      'read-only',
      origin,
      origin,
      'http://localhost:54321',
      config.SUPABASE_PUBLISHABLE_KEY,
    ),
  ).toThrow();
});
it('rejects direct access, synthetic commerce and scheduled activation without network calls', async () => {
  const transport = vi.fn();
  vi.stubGlobal('fetch', transport);
  for (const path of [
    'health',
    'admin/products',
    'media/manage/products',
    'cart/checkout',
    'cart/order',
    'admin/inventory/catalogue',
  ]) {
    const request = new Request(config.STAGING_API_ORIGIN + '/v1/' + path, {
      headers: { origin: config.STAGING_ADMIN_ORIGIN },
    });
    expect((await stage.fetch(request, config)).status).toBe(403);
    expect((await normal.fetch(request, config)).status).toBe(403);
  }
  await normal.scheduled(
    { scheduledTime: Date.now() },
    { ...config, RESERVATION_PROCESSOR_MODE: 'local' },
  );
  expect(transport).not.toHaveBeenCalled();
});
it('requires correctly scoped signed Access tokens before serving assets or proxying API reads', async () => {
  const pair = await crypto.subtle.generateKey(
    {
      name: 'RSASSA-PKCS1-v1_5',
      modulusLength: 2048,
      publicExponent: new Uint8Array([1, 0, 1]),
      hash: 'SHA-256',
    },
    true,
    ['sign', 'verify'],
  );
  const key = await crypto.subtle.exportKey('jwk', pair.publicKey);
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    if (String(input) !== config.ACCESS_ISSUER + '/cdn-cgi/access/certs')
      throw Error('Unexpected network');
    return Response.json({ keys: [{ ...key, kid: 'local', alg: 'RS256' }] });
  });
  const now = Math.floor(Date.now() / 1000);
  const encode = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString('base64url');
  async function token(aud: string, exp = now + 300) {
    const content =
      encode({ alg: 'RS256', kid: 'local' }) +
      '.' +
      encode({
        aud,
        iss: config.ACCESS_ISSUER,
        sub: 'local',
        email: 'qa@example.test',
        exp,
        iat: now,
      });
    return (
      content +
      '.' +
      Buffer.from(
        await crypto.subtle.sign(
          'RSASSA-PKCS1-v1_5',
          pair.privateKey,
          new TextEncoder().encode(content),
        ),
      ).toString('base64url')
    );
  }
  for (const surface of ['storefront', 'admin'] as const) {
    const admin = surface === 'admin';
    const site = admin
      ? config.STAGING_ADMIN_ORIGIN
      : config.STAGING_STOREFRONT_ORIGIN;
    const aud = admin ? config.ACCESS_ADMIN_AUD : config.ACCESS_STOREFRONT_AUD;
    const jwt = await token(aud);
    const render = vi.fn(async () => new Response('shell'));
    const call = (path: string, value: string, method = 'GET') =>
      edge(
        new Request(site + path, {
          method,
          headers: { 'Cf-Access-Jwt-Assertion': value },
        }),
        { ...config, API: { fetch: (r) => stage.fetch(r, config) } },
        surface,
        render,
      );
    for (const bad of [
      '',
      jwt + 'x',
      await token(aud, now - 1),
      await token('c'.repeat(64)),
    ])
      expect((await call('/', bad)).status).toBe(403);
    expect(render).not.toHaveBeenCalled();
    expect(await (await call('/dashboard', jwt)).text()).toBe('shell');
    const authHeaders = { 'Cf-Access-Jwt-Assertion': jwt };
    const API = { fetch: (req: Request) => stage.fetch(req, config) };
    if (admin) {
      const asset = vi.fn(async () => new Response('protected shell'));
      const bindings = { ...config, API, ASSETS: { fetch: asset } };
      expect(
        (await adminEntry.fetch(new Request(site + '/products'), bindings))
          .status,
      ).toBe(403);
      expect(asset).not.toHaveBeenCalled();
      expect(
        await (
          await adminEntry.fetch(
            new Request(site + '/products', { headers: authHeaders }),
            bindings,
          )
        ).text(),
      ).toBe('protected shell');
    }
    const page = new Request(site + '/', { headers: authHeaders });
    const response = await edge(
      page,
      { ...config, API },
      surface,
      async (service) => {
        expect(
          (
            await service.fetch(
              new Request('https://other.example.test/v1/health'),
            )
          ).status,
        ).toBe(403);
        return service.fetch(new Request(site + '/v1/health'));
      },
    );
    expect(response.status).toBe(200);
    for (const patch of [
      { APP_ENV: 'production' },
      { RESERVATION_PROCESSOR_MODE: 'local' },
      { PAYMENT_MODE: 'live' },
      { EMAIL_MODE: 'live' },
      { SHIPPING_MODE: 'live' },
      { SUPABASE_SECRET_KEY: '' },
    ]) {
      expect(
        (
          await stage.fetch(
            new Request(config.STAGING_API_ORIGIN + '/v1/health', {
              headers: { ...authHeaders, origin: site },
            }),
            { ...config, ...patch },
          )
        ).status,
      ).toBe(403);
    }
    const health = await call('/v1/health', jwt);
    expect(health.status).toBe(200);
    expect(health.headers.get('cache-control')).toBe('private, no-store');
    expect((await call('/v1/media/manage/products', jwt)).status).toBe(
      admin ? 401 : 403,
    );
    expect((await call('/v1/admin/products', jwt, 'POST')).status).toBe(403);
    expect((await call('/api/cart', jwt)).status).toBe(403);
  }
});
it('prevents credentials crossing origins and never signals failed administrative writes', async () => {
  const confirmed = vi.fn();
  const token = vi.fn(() => 'synthetic');
  const transport = vi.fn(
    async () =>
      new Response('upstream private detail', {
        status: 503,
        headers: { 'x-request-id': 'trace-13' },
      }),
  );
  const client = apiClient(config.STAGING_ADMIN_ORIGIN, {
    token,
    transport,
    onConfirmedWrite: confirmed,
  });
  await expect(
    client.request('//wrong.example.test/v1/health', healthResponse),
  ).rejects.toThrow('Invalid API route');
  expect(token).not.toHaveBeenCalled();
  await expect(
    client.request('/v1/admin/products', healthResponse, { method: 'POST' }),
  ).rejects.toMatchObject({ status: 503, requestId: 'trace-13', code: 'http' });
  expect(confirmed).not.toHaveBeenCalled();
  transport.mockResolvedValueOnce(new Response('<html>Access login</html>'));
  await expect(
    client.request('/v1/health', healthResponse),
  ).rejects.toMatchObject({ code: 'invalid_response' });
});
