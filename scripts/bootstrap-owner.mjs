import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { URL } from 'node:url';
const { fetch, AbortSignal } = globalThis;
const email = process.env.MELOURA_DEMO_OWNER_EMAIL?.trim().toLowerCase();
const password = process.env.MELOURA_DEMO_OWNER_PASSWORD;
if (
  !email ||
  !/^[^\s@]+@example\.test$/.test(email) ||
  !password ||
  password.length < 12
)
  throw Error(
    'Supply a synthetic example.test email and a password of at least 12 characters.',
  );
const status = JSON.parse(
  execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
);
const api = new URL(status.API_URL),
  db = new URL(status.DB_URL);
if (
  ![api, db].every((u) =>
    ['127.0.0.1', 'localhost', '[::1]'].includes(u.hostname),
  )
)
  throw Error('Local Supabase required.');
const headers = {
  'Content-Type': 'application/json',
  apikey: status.SECRET_KEY,
};
const pg = {
  ...process.env,
  PGHOST: db.hostname,
  PGPORT: db.port,
  PGUSER: decodeURIComponent(db.username),
  PGPASSWORD: decodeURIComponent(db.password),
  PGDATABASE: db.pathname.slice(1),
  PGCONNECT_TIMEOUT: '4',
};
function sql(query) {
  return execFileSync(
    'psql',
    ['-X', '-w', '-At', '-v', 'ON_ERROR_STOP=1', '-f', '-'],
    {
      input: query.endsWith(';') ? query + '\n' : query + ';\n',
      encoding: 'utf8',
      env: pg,
      stdio: ['pipe', 'pipe', 'ignore'],
    },
  ).trim();
}
if (
  sql(
    "select exists(select 1 from public.staff_members where role='owner')",
  ) !== 'f'
)
  throw Error('An owner already exists. Bootstrap did not change anything.');
const created = await fetch(api.origin + '/auth/v1/admin/users', {
  method: 'POST',
  headers,
  body: JSON.stringify({ email, password, email_confirm: true }),
  signal: AbortSignal.timeout(8000),
});
if (!created.ok) throw Error('Local Auth declined the bootstrap request.');
const { id } = await created.json();
if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id))
  throw Error('Unexpected local Auth response.');
try {
  const changes = sql(
    "begin; select pg_advisory_xact_lock(2491601); insert into public.staff_members(user_id,role,active) select '" +
      id +
      "'::uuid,'owner',true where not exists(select 1 from public.staff_members where role='owner') returning user_id; commit;",
  );
  if (!changes.includes(id)) throw Error('Another bootstrap won the lock.');
} catch {
  const cleanup = await fetch(api.origin + '/auth/v1/admin/users/' + id, {
    method: 'DELETE',
    headers,
    signal: AbortSignal.timeout(8000),
  }).catch(() => null);
  if (!cleanup?.ok)
    throw Error(
      'Owner membership was not verified; inspect the local synthetic Auth user.',
    );
  throw Error('Owner membership could not be initialized.');
}
process.stdout.write(
  'Synthetic local owner created. Sign in on the admin origin and complete TOTP enrollment.\n',
);
