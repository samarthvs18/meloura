// Adapter only for the disposable local database. No HTTP or live credentials.
import process from 'node:process';
import { execFileSync } from 'node:child_process';
import worker from '../apps/api/dist/worker.js';
const [clone, phase] = process.argv.slice(2);
if (!/^m412_[0-9a-f]{32}$/.test(clone))
  throw Error('Disposable target required');
globalThis.fetch = async (input, init) => {
  const req = new globalThis.Request(input, init);
  const { run_id: id, batch_size: batch } = await req.json();
  if (
    !req.url.endsWith('/rpc/process_reservation_expiry') ||
    !/^[0-9a-f-]{36}$/.test(id) ||
    batch !== 1
  )
    throw Error('Unexpected processor call');
  if (phase === 'before') process.kill(process.pid, 'SIGKILL');
  const raw = execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_meloura',
      'psql',
      '-X',
      '-qAt',
      '-U',
      'supabase_admin',
      '-d',
      clone,
      '-v',
      'ON_ERROR_STOP=1',
    ],
    {
      input: `select public.process_reservation_expiry('${id}',1);`,
      encoding: 'utf8',
    },
  );
  if (phase === 'after') process.kill(process.pid, 'SIGKILL');
  return globalThis.Response.json(JSON.parse(raw));
};
await worker.scheduled(
  { scheduledTime: Date.now() },
  {
    APP_ENV: 'test',
    SUPABASE_URL: 'http://127.0.0.1:54321',
    SUPABASE_SECRET_KEY: 'sb_secret_fixture',
    SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
    RESERVATION_PROCESSOR_MODE: 'local',
    RESERVATION_PROCESSOR_BATCH: '1',
  },
);
