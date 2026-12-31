import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';
const status = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
const db = new URL(status.DB_URL);
if (!['127.0.0.1', 'localhost', '[::1]'].includes(db.hostname))
  throw Error('A loopback database is required.');
execFileSync(
  'psql',
  [
    '-X',
    '-w',
    '-v',
    'ON_ERROR_STOP=1',
    '-f',
    'supabase/tests/schema.sql',
    '-f',
    'supabase/tests/security.sql',
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      PGHOST: db.hostname,
      PGPORT: db.port,
      PGUSER: decodeURIComponent(db.username),
      PGPASSWORD: decodeURIComponent(db.password),
      PGDATABASE: db.pathname.slice(1),
      PGCONNECT_TIMEOUT: '4',
    },
  },
);
