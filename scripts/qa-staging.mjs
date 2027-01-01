import { Buffer } from 'node:buffer';
// Exercise the dry-run Worker modules in Wrangler's local runtime. Every external
// request is intercepted. No account token, real Access assertion or hosted key.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateKeyPairSync, sign } from 'node:crypto';
import assert from 'node:assert/strict';
import process from 'node:process';
const require = createRequire(import.meta.url);
const { Miniflare, convertV4MiniflareOptions, Response } = createRequire(
  require.resolve('../apps/api/node_modules/wrangler'),
)('miniflare');
const dir = process.argv[2];
if (!dir) throw Error('Provide the dry-run parent directory');
const { privateKey, publicKey } = generateKeyPairSync('rsa', {
  modulusLength: 2048,
});
const key = {
  ...publicKey.export({ format: 'jwk' }),
  alg: 'RS256',
  kid: 'fixture',
};
const issuer = 'https://fixture.cloudflareaccess.com';
const shop = 'https://shop.example.test',
  admin = 'https://admin.example.test',
  api = 'https://api.example.test';
const encode = (v) => Buffer.from(JSON.stringify(v)).toString('base64url');
function jwt(aud) {
  const now = Math.floor(Date.now() / 1000);
  const data =
    encode({ alg: 'RS256', kid: key.kid }) +
    '.' +
    encode({
      aud,
      iss: issuer,
      sub: 'fixture',
      email: 'qa@example.test',
      iat: now,
      exp: now + 300,
    });
  return (
    data +
    '.' +
    sign('sha256', Buffer.from(data), privateKey).toString('base64url')
  );
}
const common = {
  APP_ENV: 'staging',
  STAGING_CAPABILITY: 'read-only',
  STAGING_ADMIN_ORIGIN: admin,
  STAGING_API_ORIGIN: api,
  STAGING_STOREFRONT_ORIGIN: shop,
  ACCESS_ISSUER: issuer,
  ACCESS_ADMIN_AUD: 'a'.repeat(64),
  ACCESS_STOREFRONT_AUD: 'b'.repeat(64),
};
let reads = 0;
const workers = ['api', 'admin', 'storefront'].map((name) => {
  const cfg = JSON.parse(
    readFileSync('apps/' + name + '/wrangler.staging.json', 'utf8'),
  );
  return {
    name,
    modules: true,
    modulesRoot: resolve(dir, name),
    scriptPath: resolve(dir, name, 'staging.js'),
    compatibilityDate: cfg.compatibility_date,
    compatibilityFlags: cfg.compatibility_flags,
    bindings: {
      ...cfg.vars,
      ...common,
      ...(name === 'api'
        ? {
            SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
            SUPABASE_SECRET_KEY: 'sb_secret_fixture',
            ALLOWED_ORIGINS: shop + ',' + admin,
          }
        : {}),
    },
    serviceBindings:
      name === 'api'
        ? {}
        : {
            API: 'api',
            ASSETS: async () => new Response('synthetic asset'),
          },
    outboundService: async (req) => {
      if (req.url === issuer + '/cdn-cgi/access/certs')
        return Response.json({ keys: [key] });
      if (
        name === 'api' &&
        req.url.startsWith(cfg.vars.SUPABASE_URL + '/rest/v1/') &&
        req.method === 'GET'
      ) {
        reads++;
        return Response.json([], {
          headers: { 'content-range': '*/0' },
        });
      }
      return new Response(null, { status: 403 });
    },
  };
});
const mf = new Miniflare(convertV4MiniflareOptions({ workers }));
try {
  const service = await mf.getWorker('api');
  assert.equal((await service.fetch(api + '/v1/health')).status, 403);
  for (const [name, origin, aud] of [
    ['admin', admin, common.ACCESS_ADMIN_AUD],
    ['storefront', shop, common.ACCESS_STOREFRONT_AUD],
  ]) {
    const worker = await mf.getWorker(name);
    const headers = { 'Cf-Access-Jwt-Assertion': jwt(aud) };
    const route = name === 'admin' ? '/dashboard' : '/collections';
    assert.equal((await worker.fetch(origin + route)).status, 403);
    assert.equal(
      (await worker.fetch(origin + '/api/cart', { headers })).status,
      403,
    );
    assert.equal(
      (await worker.fetch(origin + '/v1/health', { headers })).status,
      200,
    );
    const res = await worker.fetch(origin + route, { headers });
    const html = await res.text();
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('cache-control'), 'private, no-store');
    if (name === 'storefront') {
      assert.ok(
        html.includes('Collections') &&
          html.includes('</html>') &&
          !html.includes('Catalogue unavailable'),
      );
      assert.ok(reads > 0);
    } else assert.equal(html, 'synthetic asset');
    process.stdout.write(name + ' protected local Worker PASS\n');
  }
} finally {
  await mf.dispose();
}
