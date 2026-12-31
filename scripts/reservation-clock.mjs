import process from 'node:process';
import { setTimeout } from 'node:timers/promises';

const interval = Number(process.env.MELOURA_EXPIRY_INTERVAL_SECONDS ?? '60');
if (!Number.isInteger(interval) || interval < 5 || interval > 3600)
  throw new Error(
    'Expected a local reservation interval between 5 and 3600 seconds',
  );
const port = Number(process.env.MELOURA_EXPIRY_PORT ?? '8787');
if (!Number.isInteger(port) || port < 1024 || port > 65535)
  throw new Error('Invalid local Worker port');
const endpoint = 'http://127.0.0.1:' + port + '/cdn-cgi/local/scheduled';
const stopped = new globalThis.AbortController();
process.once('SIGINT', () => stopped.abort());
process.once('SIGTERM', () => stopped.abort());
while (!stopped.signal.aborted) {
  try {
    const response = await globalThis.fetch(endpoint, {
      signal: globalThis.AbortSignal.timeout(20000),
    });
    if (!response.ok) throw Error('Local scheduled event did not complete');
  } catch {
    process.stderr.write(
      'Local reservation tick failed. The next tick will retry eligible work.\n',
    );
  }
  await setTimeout(interval * 1000, undefined, {
    signal: stopped.signal,
  }).catch(() => {});
}
