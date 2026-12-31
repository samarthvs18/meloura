import { spawnSync } from 'node:child_process';

// Only the isolated local stack. Keep the archive and row values in memory.
function docker(args, input) {
  const result = spawnSync(
    'docker',
    ['exec', '-i', 'supabase_db_meloura', ...args],
    { input, maxBuffer: 8 * 1024 * 1024 },
  );
  if (result.status !== 0)
    throw Error('Local restore rehearsal failed at ' + args[0]);
  return result.stdout;
}
const archive = docker([
  'pg_dump',
  '-U',
  'postgres',
  '-d',
  'postgres',
  '-Fc',
  '--data-only',
  '-t',
  'public.products',
  '-t',
  'public.product_variants',
]);
const restored = docker(
  ['pg_restore', '--data-only', '-f', '-'],
  archive,
).toString('utf8');
const sql = ['begin;'];
for (const [name, count] of [
  ['products', 4],
  ['product_variants', 20],
]) {
  const lines = restored.split('\n');
  const start = lines.findIndex((line) =>
    line.startsWith('COPY public.' + name + ' ('),
  );
  const end = lines.indexOf('\\.', start);
  if (
    start < 0 ||
    end - start !== count + 1 ||
    !/^COPY public\.[a-z_]+ \([a-z0-9_, ]+\) FROM stdin;$/.test(lines[start])
  )
    throw Error(
      'Unexpected catalogue COPY or active fixtures. Run against the idle confirmed local seed.',
    );
  sql.push(
    'create temp table restored_' +
      name +
      ' (like public.' +
      name +
      ' including constraints);',
    lines[start].replace('COPY public.', 'COPY pg_temp.restored_'),
    ...lines.slice(start + 1, end + 1),
    'select 1 / (count(*)=' + count + ')::int from restored_' + name + ';',
    'select 1 / (count(*)=' + count + ')::int from public.' + name + ';',
    'select 1 / (not exists(select * from public.' +
      name +
      ' except all select * from restored_' +
      name +
      '))::int;',
  );
}
sql.push('rollback;');
docker(
  ['psql', '-X', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1'],
  sql.join('\n') + '\n',
);
globalThis.console.log(
  'Local catalogue archive restored and compared in temporary tables.',
);
