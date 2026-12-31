import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { requestClient } from '../../apps/api/src/database';
import { privilegedClient } from '../../apps/api/src/privileged-database';
const status = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
function local(value: string) {
  const u = new URL(value);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(u.hostname))
    throw Error('Local endpoints required');
  return u;
}
const db = local(status.DB_URL);
const env = {
  APP_ENV: 'test',
  ALLOWED_ORIGINS: 'http://localhost:3000',
  SUPABASE_URL: local(status.API_URL).origin,
  SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
};
it('queries PostgreSQL without writes', () => {
  const output = execFileSync(
    'psql',
    [
      '-X',
      '-w',
      '-At',
      '-v',
      'ON_ERROR_STOP=1',
      '-c',
      "select 1, current_schema(), to_regclass('supabase_migrations.schema_migrations') is not null",
    ],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PGHOST: db.hostname,
        PGPORT: db.port,
        PGUSER: decodeURIComponent(db.username),
        PGPASSWORD: decodeURIComponent(db.password),
        PGDATABASE: db.pathname.slice(1),
        PGCONNECT_TIMEOUT: '4',
      },
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  );
  expect(output.trim()).toMatch(/^1\|public\|[tf]$/);
});
it('authorizes local REST schema, Auth settings and SDK Storage reads', async () => {
  const rest = await fetch(env.SUPABASE_URL + '/rest/v1/', {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
    signal: AbortSignal.timeout(4000),
  });
  expect(rest.status).toBe(200);
  expect(await rest.json()).toHaveProperty('paths');
  const auth = await fetch(env.SUPABASE_URL + '/auth/v1/settings', {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY },
    signal: AbortSignal.timeout(4000),
  });
  expect(auth.ok).toBe(true);
  expect((await requestClient(env).storage.listBuckets()).error).toBeNull();
  expect((await privilegedClient(env).storage.listBuckets()).error).toBeNull();
  const invalid = await requestClient(env).auth.getUser('invalid-test-token');
  expect(invalid.data.user).toBeNull();
  expect([401, 403]).toContain(invalid.error?.status);
});
