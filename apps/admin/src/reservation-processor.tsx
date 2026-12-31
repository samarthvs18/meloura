import { useEffect, useState } from 'react';
import { apiClient, reservationProcessorClient } from '@meloura/api-client';
import { adminBrowserClient } from './supabase';
import { Table } from './components/operations';

const readProcessor = reservationProcessorClient(
  apiClient(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787', {
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
  }),
);
const time = (value: string) => new Date(value).toLocaleString();

export function ReservationProcessorPanel() {
  const [active, setActive] = useState(false);
  const [revision, setRevision] = useState(0);
  const [health, setHealth] =
    useState<Awaited<ReturnType<typeof readProcessor>>>();
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const result = await readProcessor(controller.signal);
        if (!controller.signal.aborted) {
          setHealth(result);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    };
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 15000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [active, revision]);

  const lastRun = health?.runs.find((run) => !run.busy);
  const stale =
    lastRun && Date.now() - Date.parse(lastRun.finished_at) > 180000;
  return (
    <details onToggle={(event) => setActive(event.currentTarget.open)}>
      <summary>Reservation processor and reconciliation</summary>
      <section aria-label="Reservation processor and reconciliation">
        <button onClick={() => setRevision((value) => value + 1)}>
          Refresh processor status
        </button>
        {error && (
          <p role="alert">
            Processor status is unavailable in this environment.
          </p>
        )}
        {active && !health && !error && (
          <p role="status">Loading processor status…</p>
        )}
        {health && (
          <>
            <p>
              Overdue unflagged reservations{' '}
              {health.overdue > 1000 ? '1,000+' : health.overdue}
            </p>
            <p>
              {lastRun
                ? 'Last completed batch ' + time(lastRun.finished_at)
                : 'No completed batch recorded.'}
            </p>
            {stale && (
              <p role="status">
                The last completed batch is more than three minutes old.
              </p>
            )}
            <h3>Recent batches</h3>
            <Table
              heads={[
                'Finished',
                'Duration (ms)',
                'Examined',
                'Released',
                'Flagged',
                'Failed',
                'Lock',
              ]}
              rows={health.runs.map((run) => [
                time(run.finished_at),
                Date.parse(run.finished_at) - Date.parse(run.started_at),
                run.examined,
                run.released,
                run.flagged,
                run.failed,
                run.busy ? 'Busy' : 'Acquired',
              ])}
            />
            <h3>Reconciliation queue</h3>
            {health.issues.length ? (
              <Table
                heads={[
                  'Reservation UUID',
                  'Category',
                  'State',
                  'Attempts',
                  'Next retry',
                ]}
                rows={health.issues.map((issue) => [
                  issue.reservation_id,
                  issue.category.replaceAll('_', ' '),
                  issue.state,
                  issue.attempts,
                  issue.retry_at ? time(issue.retry_at) : '—',
                ])}
              />
            ) : (
              <p>No open processor issues.</p>
            )}
          </>
        )}
      </section>
    </details>
  );
}
