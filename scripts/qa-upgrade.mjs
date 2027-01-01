import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
const name = 'm413_' + randomUUID().replaceAll('-', '');
const run = (cmd, args, input) =>
  execFileSync(
    'docker',
    ['exec', '-i', 'supabase_db_meloura', cmd, '-U', 'supabase_admin', ...args],
    { encoding: 'utf8', input, maxBuffer: 16000000 },
  );
const sql = (input) =>
  run('psql', ['-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-d', name], input);
const dir = 'supabase/migrations/';
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.sql'))
  .sort();
if (files.length !== 25 || !files[6].startsWith('20261226000003'))
  throw Error('Re-review migration scope');
run('createdb', ['-T', 'template0', name]);
try {
  sql(
    'create schema extensions;create extension pgcrypto with schema extensions;create extension "uuid-ossp" with schema extensions;',
  );
  sql(
    run('pg_dump', [
      '-s',
      '-n',
      'auth',
      '-n',
      'storage',
      '-d',
      'postgres',
      '--no-privileges',
    ]).replace(/^CREATE POLICY meloura_media_backend_only .*$/gm, ''),
  );
  for (const [idx, file] of files.entries()) {
    if (idx === 7)
      sql(
        "insert into public.products(name,slug) values ('Synthetic upgrade','synthetic-upgrade');",
      );
    sql(readFileSync(dir + file, 'utf8'));
  }
  if (
    sql(
      "select count(*) from public.products where slug='synthetic-upgrade' and status='draft' and not has_function_privilege('anon','public.local_order_cancel(uuid,integer,uuid,uuid,uuid)','execute')",
    ).trim() !== '1'
  )
    throw Error('Upgrade failed');
  globalThis.console.log(
    'PASS 7 + 18 with retained draft and restricted cancellation',
  );
} finally {
  run('dropdb', [name]);
}
