import { execFileSync, spawnSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';

const [mode, ...extra] = process.argv.slice(2);
const files = {
  seed: 'supabase/seeds/confirmed-catalogue.sql',
  verify: 'supabase/tests/confirmed-catalogue.sql',
};
if ((mode !== 'seed' && mode !== 'verify') || extra.length)
  throw Error('Expected seed or verify. Database overrides are unsupported.');

const status = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
const db = new URL(status.DB_URL);
const loopback = ['127.0.0.1', 'localhost', '[::1]'];
const api = new URL(status.API_URL);
if (
  db.protocol !== 'postgresql:' ||
  !loopback.includes(db.hostname) ||
  db.port !== '54322' ||
  db.pathname !== '/postgres' ||
  db.search ||
  db.hash ||
  api.protocol !== 'http:' ||
  !loopback.includes(api.hostname) ||
  api.port !== '54321'
)
  throw Error(
    'The repository local Supabase stack on ports 54321/54322 is required.',
  );

const safeEnv = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('PG')),
);
const result = spawnSync(
  'psql',
  [
    '-X',
    '-w',
    '--single-transaction',
    '-v',
    'ON_ERROR_STOP=1',
    '-f',
    files[mode],
  ],
  {
    stdio: 'inherit',
    env: {
      ...safeEnv,
      PGHOST: db.hostname.replace(/^\[|\]$/g, ''),
      PGPORT: db.port,
      PGUSER: decodeURIComponent(db.username),
      PGPASSWORD: decodeURIComponent(db.password),
      PGDATABASE: db.pathname.slice(1),
      PGSSLMODE: 'disable',
      PGCONNECT_TIMEOUT: '4',
    },
  },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
