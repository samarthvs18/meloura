import { useEffect, useRef, useState, type FormEvent } from 'react';
import { apiClient, orderClient } from '@meloura/api-client';
import { adminBrowserClient } from './supabase';

const api = orderClient(
  apiClient(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787', {
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
  }),
).staff;
const money = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    value / 100,
  );

export function LiveOrders({
  orderId,
  canCancel,
}: {
  orderId?: string;
  canCancel: boolean;
}) {
  const [rows, setRows] = useState<Awaited<ReturnType<typeof api.list>>>([]);
  const [detail, setDetail] = useState<Awaited<
    ReturnType<typeof api.detail>
  > | null>(null);
  const [counts, setCounts] = useState<Awaited<
    ReturnType<typeof api.summary>
  > | null>(null);
  const [query, setQuery] = useState({
    reference: '',
    status: '',
    delivery: '',
    direction: 'newest',
    offset: 0,
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [readyToCancel, setReadyToCancel] = useState(false);
  const pending = useRef<Parameters<typeof api.cancel>[0] | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const load = async () => {
      if (pending.current) return;
      try {
        if (orderId) {
          const current = await api.detail(orderId, controller.signal);
          if (!controller.signal.aborted)
            setDetail((previous) =>
              previous?.id === current.id && previous.version > current.version
                ? previous
                : current,
            );
        } else {
          const params = new URLSearchParams({ offset: String(query.offset) });
          if (query.status) params.set('status', query.status);
          if (query.reference) params.set('reference', query.reference);
          if (query.delivery) params.set('delivery', query.delivery);
          params.set('direction', query.direction);
          const [items, totals] = await Promise.all([
            api.list(params, controller.signal),
            api.summary(controller.signal),
          ]);
          if (!controller.signal.aborted) {
            setRows(items);
            setCounts(totals);
          }
        }
        if (!controller.signal.aborted) setError('');
      } catch {
        if (!controller.signal.aborted)
          setError('Orders are unavailable. Refresh to try again.');
      } finally {
        if (!controller.signal.aborted) setBusy(false);
      }
    };
    void load();
    const interval = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, 10000);
    return () => {
      controller.abort();
      clearInterval(interval);
    };
  }, [orderId, query]);

  function filters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const entries = new FormData(event.currentTarget);
    setQuery({
      reference: String(entries.get('reference') ?? '')
        .trim()
        .toUpperCase(),
      status: String(entries.get('status') ?? ''),
      delivery: String(entries.get('delivery') ?? ''),
      direction: String(entries.get('direction') ?? 'newest'),
      offset: 0,
    });
  }

  async function cancel() {
    if (!detail || busy) return;
    pending.current ??= {
      orderId: detail.id,
      operationId: crypto.randomUUID(),
      version: detail.version,
    };
    setBusy(true);
    try {
      setDetail(await api.cancel(pending.current));
      pending.current = null;
      setError('');
      setReadyToCancel(false);
    } catch {
      setError(
        'Cancellation could not be confirmed. Retry the same request or refresh this page.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Live local orders">
      <p>Local simulated orders. Payment and fulfilment are disabled.</p>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Loading orders…</p>}
      {orderId ? (
        <>
          <p>
            <a href="/orders">Back to orders</a>
          </p>
          {detail && (
            <>
              <h2>{detail.reference}</h2>
              <p>
                {detail.status === 'draft'
                  ? 'Recorded · Unpaid'
                  : detail.status}{' '}
                · Fulfilment not ready
              </p>
              <p>
                Merchandise subtotal {money(detail.subtotalPaise)} · Final
                payable amount unavailable
              </p>
              <p>
                Simulated {detail.delivery.method} delivery ·{' '}
                {money(detail.delivery.chargePaise)}
              </p>
              <ul>
                {detail.items.map((item, index) => (
                  <li key={index}>
                    {item.name} · {item.pieces} pieces × {item.quantity} ·{' '}
                    {money(item.subtotalPaise)}
                  </li>
                ))}
              </ul>
              <h3>Stock reservation</h3>
              <p>
                {detail.reservation.status} · Expires{' '}
                {new Date(detail.reservation.expiresAt).toLocaleString()}
              </p>
              {detail.reservation.reconciliationRequired && (
                <p role="status">Inventory reconciliation is required.</p>
              )}
              <h3>Order history</h3>
              <ol>
                {detail.history.map((entry, index) => (
                  <li key={index}>
                    {entry.status} · {new Date(entry.at).toLocaleString()}
                  </li>
                ))}
              </ol>
              {canCancel &&
                detail.status === 'draft' &&
                (!readyToCancel ? (
                  <button onClick={() => setReadyToCancel(true)}>
                    Cancel unpaid order
                  </button>
                ) : (
                  <button disabled={busy} onClick={() => void cancel()}>
                    {pending.current
                      ? 'Retry cancellation'
                      : 'Confirm cancellation'}
                  </button>
                ))}
            </>
          )}
        </>
      ) : (
        <>
          {counts && (
            <p role="status">
              {counts.draft +
                counts.cancelled +
                counts.expired +
                counts.exception}{' '}
              local orders · {counts.draft} unpaid · {counts.cancelled}{' '}
              cancelled · {counts.expired} expired · {counts.exception} need
              reconciliation
            </p>
          )}
          <form onSubmit={filters}>
            <label>
              Order reference{' '}
              <input name="reference" maxLength={48} pattern="[A-Za-z0-9-]+" />
            </label>
            <label>
              Status{' '}
              <select name="status">
                <option value="">All statuses</option>
                <option value="draft">Recorded and unpaid</option>
                <option value="cancelled">Cancelled</option>
                <option value="expired">Expired</option>
                <option value="exception">Reconciliation required</option>
              </select>
            </label>
            <label>
              Delivery method{' '}
              <select name="delivery">
                <option value="">All methods</option>
                <option value="local">Local</option>
                <option value="domestic">Domestic</option>
              </select>
            </label>
            <label>
              Sort{' '}
              <select name="direction">
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </label>
            <button type="submit">Apply filters</button>
          </form>
          {!busy && !rows.length && !error && <p>No matching orders.</p>}
          <div
            className="table-wrap"
            tabIndex={0}
            aria-label="Scrollable order table"
          >
            <table>
              <thead>
                <tr>
                  <th>Reference</th>
                  <th>Status</th>
                  <th>Merchandise subtotal</th>
                  <th>Delivery</th>
                  <th>Created</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td>
                      <a href={'/orders/' + row.id}>{row.public_ref}</a>
                    </td>
                    <td>{row.status === 'draft' ? 'Unpaid' : row.status}</td>
                    <td>{money(row.subtotal_paise)}</td>
                    <td>{row.delivery_method}</td>
                    <td>{new Date(row.created_at).toLocaleString()}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            disabled={query.offset === 0}
            onClick={() =>
              setQuery({ ...query, offset: Math.max(0, query.offset - 20) })
            }
          >
            Previous page
          </button>
          <button
            disabled={rows.length < 20}
            onClick={() => setQuery({ ...query, offset: query.offset + 20 })}
          >
            Next page
          </button>
        </>
      )}
    </section>
  );
}
