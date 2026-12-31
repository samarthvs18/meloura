import process from 'node:process';
import { URL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
let status;
try {
  status = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
} catch {
  process.stderr.write(
    'Start the local stack with pnpm db:start before running pnpm env:local.\n',
  );
  process.exit(1);
}
const loopback = (value) =>
  ['localhost', '127.0.0.1', '[::1]'].includes(new URL(value).hostname);
if (!loopback(status.API_URL) || !loopback(status.DB_URL))
  throw Error('Expected local Supabase endpoints');
for (const name of ['PUBLISHABLE_KEY', 'SECRET_KEY'])
  if (!status[name] || /[\r\n]/.test(status[name]))
    throw Error('Local CLI output is missing ' + name);
const write = (file, values) => {
  let previous = '';
  try {
    previous = readFileSync(file, 'utf8');
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  const lines = previous
    .split(/\r?\n/)
    .filter(
      (line) =>
        !Object.hasOwn(
          values,
          line.match(/^\s*(?:export\s+)?([A-Z0-9_]+)\s*=/)?.[1] ?? '',
        ),
    );
  writeFileSync(
    file,
    [
      ...lines.filter(Boolean),
      ...Object.entries(values).map(([k, v]) => k + '=' + v),
      '',
    ].join('\n'),
    { mode: 0o600 },
  );
  chmodSync(file, 0o600);
};
const app = 'http://localhost:3000',
  admin = 'http://localhost:5173',
  api = 'http://127.0.0.1:8787';
write('apps/storefront/.env.local', {
  NEXT_PUBLIC_API_BASE_URL: api,
  STOREFRONT_ORIGIN: app,
  NEXT_PUBLIC_SUPABASE_URL: status.API_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
});
write('apps/admin/.env.local', {
  VITE_API_BASE_URL: api,
  VITE_APP_URL: admin,
  VITE_SUPABASE_URL: status.API_URL,
  VITE_SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
});
write('apps/api/.dev.vars', {
  APP_ENV: 'development',
  ALLOWED_ORIGINS: app + ',' + admin,
  SUPABASE_URL: status.API_URL,
  SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
  SUPABASE_SECRET_KEY: status.SECRET_KEY,
  PAYMENT_MODE: 'mock',
  SHIPPING_MODE: 'mock',
  EMAIL_MODE: 'mock',
});
process.stdout.write(
  `Configured local environment files (keys redacted). Supabase API: ${status.API_URL}. Studio: ${status.STUDIO_URL}. PostgreSQL port: ${new URL(status.DB_URL).port}.\n`,
);
