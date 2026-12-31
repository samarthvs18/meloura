import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import { localAuth } from '../../apps/api/test-support/local-staff';

it('enforces allowed browser origins and rejects requests without staff authorization', async () => {
  const { env } = localAuth();
  const request = (path: string, init?: RequestInit) =>
    app.request('http://127.0.0.1:8787/v1' + path, init, env);
  const headers = {
    'Access-Control-Request-Method': 'POST',
    'Access-Control-Request-Headers': 'authorization,content-type',
  };
  const allowed = await request('/media/manage/products/test/actions', {
    method: 'OPTIONS',
    headers: { ...headers, Origin: 'http://localhost:5173' },
  });
  expect(allowed.status).toBe(204);
  expect(allowed.headers.get('Access-Control-Allow-Origin')).toBe(
    'http://localhost:5173',
  );
  expect(allowed.headers.get('Access-Control-Allow-Headers')).toMatch(
    /Authorization/i,
  );
  const denied = await request('/media/manage/products/test/actions', {
    method: 'OPTIONS',
    headers: { ...headers, Origin: 'https://unapproved.example.test' },
  });
  expect(denied.headers.get('Access-Control-Allow-Origin')).toBeNull();
  const unauthenticated = await request('/media/manage/products/test/actions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  expect(unauthenticated.status).toBe(401);
  expect(unauthenticated.headers.get('cache-control')).toBe('no-store');
  expect(unauthenticated.headers.get('x-request-id')).toMatch(
    /^[0-9a-f-]{36}$/,
  );
  expect((await request('/media/public/invalid')).status).toBe(404);
});

it('fails closed on local dependency unavailability and invalid environment configuration', async () => {
  const { env } = localAuth();
  const unavailable = { ...env, SUPABASE_URL: 'http://127.0.0.1:1' };
  const response = await app.request(
    'http://127.0.0.1:8787/v1/media/manage/products',
    { headers: { Authorization: 'Bearer synthetic-test-token' } },
    unavailable,
  );
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({
    error: { code: 'AUTH_UNAVAILABLE' },
  });

  const invalid = await app.request(
    'http://127.0.0.1:8787/v1/health',
    {},
    {
      ...env,
      SUPABASE_URL: 'https://unapproved.example.test',
    },
  );
  expect(invalid.status).toBe(503);
  expect(await invalid.json()).toEqual({
    error: 'Invalid API configuration',
    variables: ['SUPABASE_URL'],
  });
});
