import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import { getHealth } from '../../packages/api-client/src/index';
const env = { ALLOWED_ORIGINS: 'http://localhost:5173' };
it('serves the shared health contract', async () => {
  const result = await getHealth('http://api.test', async (input, init) =>
    app.request(input.toString(), init, env),
  );
  expect(result.data.status).toBe('ok');
});
it.each([
  ['http://localhost:5173', 'http://localhost:5173'],
  ['http://outside.test', null],
])('handles origin %s', async (origin, expected) => {
  const response = await app.request(
    '/v1/health',
    { headers: { Origin: origin! } },
    env,
  );
  expect(response.headers.get('access-control-allow-origin')).toBe(expected);
});

it('answers a permitted browser preflight', async () => {
  const response = await app.request(
    '/v1/health',
    {
      method: 'OPTIONS',
      headers: {
        Origin: env.ALLOWED_ORIGINS,
        'Access-Control-Request-Method': 'GET',
      },
    },
    env,
  );
  expect(response.status).toBe(204);
  expect(response.headers.get('access-control-allow-methods')).toContain('GET');
});

it('rejects an incompatible health response', async () => {
  await expect(
    getHealth('http://api.test', async () => Response.json({ status: 'ok' })),
  ).rejects.toThrow();
});
