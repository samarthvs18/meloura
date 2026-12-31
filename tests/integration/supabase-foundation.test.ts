import { expect, it } from 'vitest';
import { requestClient, dependencyError } from '../../apps/api/src/database';
import { privilegedClient } from '../../apps/api/src/privileged-database';
import app from '../../apps/api/src/index';
const env = {
  ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173',
  SUPABASE_URL: 'http://localhost:54321',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_example',
};
it('requires configuration and forks stateless authorization by request', async () => {
  expect(() => requestClient({ ...env, SUPABASE_URL: undefined })).toThrow(
    /required/,
  );
  expect(() =>
    requestClient({ ...env, SUPABASE_PUBLISHABLE_KEY: 'sb_secret_example' }),
  ).toThrow(/publishable/);
  expect(() => privilegedClient(env)).toThrow(/SUPABASE_SECRET_KEY/);
  const headers: string[] = [];
  const transport: typeof fetch = async (_url, init) => {
    headers.push(new Headers(init?.headers).get('authorization') ?? '');
    return Response.json({ data: { __typename: 'Query' } });
  };
  await Promise.all(
    ['one', 'two'].map((token) =>
      requestClient(env, token, transport)
        .schema('graphql_public')
        .rpc('graphql', { query: '{ __typename }' }),
    ),
  );
  expect(headers.sort()).toEqual(['Bearer one', 'Bearer two']);
  expect(dependencyError(401)).toBe('unauthorized');
  expect(dependencyError(0)).toBe('unavailable');
});
it('denies external readiness and handles credential-free preflight', async () => {
  expect(
    (
      await app.request(
        'https://demo.example/v1/local-readiness',
        {},
        { ...env, APP_ENV: 'development' },
      )
    ).status,
  ).toBe(404);
  for (const origin of ['http://localhost:5173', 'https://invalid.example']) {
    const response = await app.request(
      '/v1/health',
      {
        method: 'OPTIONS',
        headers: {
          Origin: origin,
          'Access-Control-Request-Method': 'GET',
          'Access-Control-Request-Headers': 'authorization,content-type',
        },
      },
      env,
    );
    expect(response.headers.get('access-control-allow-origin')).toBe(
      origin.includes('localhost') ? origin : null,
    );
    expect(response.headers.get('access-control-allow-credentials')).toBeNull();
  }
});
