import { expect, it } from 'vitest';
import {
  discovery,
  productUpdate,
  variantCreate,
} from '../../packages/contracts/src/catalogue-validation';
import { queryResult, safePaise } from '../../apps/api/src/repositories/errors';
import { apiClient } from '../../packages/api-client/src/index';
import { healthResponse } from '../../packages/contracts/src/index';
it('rejects unknown mutation fields and preserves omission, null and paise', () => {
  expect(productUpdate.safeParse({ role: 'owner' }).success).toBe(false);
  expect(productUpdate.parse({})).toEqual({});
  expect(productUpdate.parse({ description: null })).toEqual({
    description: null,
  });
  expect(discovery.safeParse({ limit: 101 }).success).toBe(false);
  expect(
    variantCreate.safeParse({
      name: 'Synthetic',
      sku: 'test',
      pieces: 17,
      pricePaise: 1299.5,
    }).success,
  ).toBe(false);
  expect(() => safePaise(Number.MAX_SAFE_INTEGER + 1)).toThrow('internal');
});
it.each([
  ['23505', 'unique'],
  ['23503', 'foreign_key'],
  ['23514', 'check'],
  ['42501', 'forbidden'],
  ['40001', 'conflict'],
])('maps %s to %s without leaking details', (upstream, code) => {
  expect(() =>
    queryResult({ data: null, status: 400, error: { code: upstream } }),
  ).toThrow(code);
});
it('injects a request token, parses the response and drops untrusted errors', async () => {
  const client = apiClient('http://localhost:8787', {
    token: () => 'synthetic-token',
    transport: async (_u, init) => {
      expect(new Headers(init?.headers).get('Authorization')).toBe(
        'Bearer synthetic-token',
      );
      return Response.json({ data: { status: 'ok', service: 'meloura-api' } });
    },
  });
  expect((await client.request('/v1/health', healthResponse)).data.status).toBe(
    'ok',
  );
  const failing = apiClient('http://localhost:8787', {
    transport: async () =>
      new Response('sensitive upstream details', {
        status: 403,
        headers: { 'x-request-id': 'request-123' },
      }),
  });
  await expect(
    failing.request('/v1/health', healthResponse),
  ).rejects.toMatchObject({
    code: 'http',
    status: 403,
    requestId: 'request-123',
    message: 'http',
  });
});
