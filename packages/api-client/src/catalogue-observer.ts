import {
  catalogueDomains,
  type CatalogueDomain,
  type CatalogueRevision,
} from '@meloura/contracts';

export function observeCatalogue(options: {
  read: (signal: AbortSignal) => Promise<CatalogueRevision | null>;
  changed: (domains: CatalogueDomain[]) => void;
  status?: (state: 'current' | 'delayed' | 'unsupported') => void;
  initial?: boolean;
  intervalMs?: number;
}) {
  let snapshot: CatalogueRevision | undefined;
  let timer: number | undefined;
  let pending: AbortController | undefined;
  let failures = 0;
  let stopped = false;
  let lastStarted = 0;
  const interval = options.intervalMs ?? 8000;
  function schedule(delay: number) {
    window.clearTimeout(timer);
    if (!stopped && document.visibilityState === 'visible' && navigator.onLine)
      timer = window.setTimeout(() => void poll(), delay);
  }
  async function poll() {
    if (
      pending ||
      stopped ||
      document.visibilityState !== 'visible' ||
      !navigator.onLine
    )
      return;
    const abort = new AbortController();
    pending = abort;
    lastStarted = performance.now();
    try {
      const result = await options.read(abort.signal);
      if (stopped || abort.signal.aborted) return;
      if (!result) {
        options.status?.('unsupported');
        stop();
        return;
      }
      const changes = catalogueDomains.filter((domain) =>
        snapshot
          ? snapshot[domain] !== result[domain]
          : options.initial === true,
      );
      snapshot = result;
      failures = 0;
      options.status?.('current');
      if (changes.length) options.changed(changes);
    } catch {
      if (!stopped && !abort.signal.aborted) {
        failures = Math.min(failures + 1, 3);
        options.status?.('delayed');
      }
    } finally {
      pending = undefined;
      schedule(
        failures
          ? Math.min(interval * 2 ** failures, 30000)
          : interval + Math.random() * 1000,
      );
    }
  }
  function wake() {
    if (pending) return;
    schedule(Math.max(0, 1000 - (performance.now() - lastStarted)));
  }
  function visibility() {
    if (document.visibilityState === 'hidden') window.clearTimeout(timer);
    else wake();
  }
  function stop() {
    stopped = true;
    pending?.abort();
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibility);
    window.removeEventListener('online', wake);
    window.removeEventListener('focus', wake);
  }
  document.addEventListener('visibilitychange', visibility);
  window.addEventListener('online', wake);
  window.addEventListener('focus', wake);
  schedule(0);
  return { wake, stop };
}
