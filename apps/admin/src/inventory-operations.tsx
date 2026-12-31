import { useEffect, useState, type FormEvent } from 'react';
import {
  inventoryOperationalCommand,
  movementTypes,
  stockReasons,
  type inventoryPoolBalance,
} from '@meloura/contracts';
import { ApiError, type catalogueClient } from '@meloura/api-client';
import { Dialog } from './components/editor';
import { Table } from './components/operations';
import { adminBrowserClient } from './supabase';
import { confirmedCatalogueWrite } from './catalogue-sync';

type Api = ReturnType<typeof catalogueClient>['admin'];
type Balance = ReturnType<typeof inventoryPoolBalance.parse>;
type Command = ReturnType<typeof inventoryOperationalCommand.parse>;
type Movement = Awaited<ReturnType<Api['inventoryMovement']>>;
type Filter = {
  type?: string;
  from?: string;
  to?: string;
  actor?: string;
  sort: string;
  offset: number;
};
const label = (type: string) => type.replaceAll('_', ' ');
const origin = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787';

export function InventoryOperations({
  api,
  id,
  balance,
  revision,
  editable,
  owner,
  onSaved,
}: {
  api: Api;
  id: string;
  balance: Balance;
  revision: number;
  editable: boolean;
  owner: boolean;
  onSaved: () => void;
}) {
  const [filter, setFilter] = useState<Filter>({ sort: 'newest', offset: 0 });
  const [history, setHistory] =
    useState<Awaited<ReturnType<Api['inventoryMovements']>>>();
  const [report, setReport] =
    useState<Awaited<ReturnType<Api['inventoryIntegrity']>>>();
  const [counts, setCounts] =
    useState<Awaited<ReturnType<Api['inventoryCounts']>>>();
  const [summary, setSummary] =
    useState<Awaited<ReturnType<Api['inventorySummary']>>>();
  const [detail, setDetail] = useState<Movement>();
  const [basis, setBasis] = useState<Balance>();
  const [review, setReview] = useState<{ command: Command; result?: number }>();
  const [pending, setPending] = useState<Command>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [refresh, reload] = useState(0);
  const [mode, setMode] = useState('production');

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      api.inventoryMovements(id, filter, controller.signal),
      api.inventoryIntegrity(id, controller.signal),
      api.inventoryCounts(id, controller.signal),
      api.inventorySummary(
        id,
        { from: filter.from, to: filter.to },
        controller.signal,
      ),
    ]).then(
      ([page, integrity, countHistory, period]) => {
        if (controller.signal.aborted) return;
        setHistory(page);
        setReport(integrity);
        setCounts(countHistory);
        setSummary(period);
      },
      () => {
        if (!controller.signal.aborted)
          setError('Inventory history could not be loaded.');
      },
    );
    return () => controller.abort();
  }, [api, id, filter, revision, refresh]);

  async function save(command: Command) {
    setBusy(true);
    setPending(command);
    setError('');
    try {
      const receipt = await api.operateInventory(id, command);
      setPending(undefined);
      setBasis(undefined);
      setStatus(
        receipt.countId
          ? 'Physical count recorded.'
          : command.operation === 'flag'
            ? 'Inventory flagged for investigation.'
            : 'Stock movement recorded.',
      );
      onSaved();
      reload((value) => value + 1);
      confirmedCatalogueWrite();
    } catch (failure) {
      if (
        failure instanceof ApiError &&
        failure.status &&
        failure.status < 500
      ) {
        setPending(undefined);
        setBasis(undefined);
        onSaved();
        reload((value) => value + 1);
        setError(
          failure.status === 409
            ? 'Stock changed. Review the new balance and recount before confirming.'
            : 'The operation was rejected. Review stock, access and the integrity report.',
        );
      } else {
        setError(
          'The outcome is uncertain. Confirm the existing operation with the same request.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function propose(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const action = String(fields.get('operation'));
    const raw = String(fields.get('quantity') ?? '');
    const recorded = basis ?? balance;
    const parsed = inventoryOperationalCommand.safeParse({
      operation: action,
      operationId: crypto.randomUUID(),
      version: recorded.version,
      notes: fields.get('notes'),
      ...(action === 'reverse'
        ? { movementId: detail?.id }
        : action === 'flag'
          ? {}
          : { quantity: raw ? Number(raw) : undefined }),
    });
    if (!parsed.success) {
      setError('Enter a valid quantity and add an explanation when required.');
      return;
    }
    const command = parsed.data;
    const result =
      command.operation === 'count'
        ? command.quantity
        : command.operation === 'reverse'
          ? recorded.on_hand - (detail?.delta_on_hand ?? 0)
          : command.operation === 'flag'
            ? undefined
            : recorded.on_hand +
              (['production', 'restock', 'positive_adjustment'].includes(
                command.operation,
              )
                ? command.quantity
                : -command.quantity);
    setReview({ command, result });
  }

  async function download() {
    try {
      const session = (await adminBrowserClient().auth.getSession()).data
        .session;
      if (!session) throw Error('Session unavailable');
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(filter))
        if (value !== undefined) query.set(key, String(value));
      const response = await fetch(
        origin + '/v1/admin/inventory/pools/' + id + '/export?' + query,
        {
          headers: { Authorization: 'Bearer ' + session.access_token },
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        },
      );
      if (!response.ok) throw Error('Export unavailable');
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = 'inventory-movements.csv';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setError('Movement export could not be downloaded.');
    }
  }

  return (
    <section aria-label="Stock operations and history">
      <h3>Stock operations and history</h3>
      {error && <p role="alert">{error}</p>}
      {status && <p role="status">{status}</p>}
      {report && (
        <p>
          Integrity:{' '}
          {report.flagged
            ? 'Flagged for investigation'
            : report.consistent
              ? 'Verified'
              : 'Discrepancy detected'}{' '}
          · Recorded {report.balance} · Ledger {report.ledger} pieces
        </p>
      )}
      {editable && (
        <form
          onSubmit={propose}
          onChange={() => setBasis((value) => value ?? balance)}
        >
          <fieldset disabled={busy || !!pending}>
            <label>
              Operation
              <select
                value={mode}
                name="operation"
                aria-label="Operation"
                onChange={(event) => setMode(event.target.value)}
              >
                {stockReasons.map((reason) => (
                  <option key={reason} value={reason}>
                    {label(reason)}
                  </option>
                ))}
                <option value="count">Reconcile physical count</option>
                {owner && report && !report.consistent && !report.flagged && (
                  <option value="flag">Flag integrity discrepancy</option>
                )}
                {owner && detail && (
                  <option value="reverse">Reverse selected movement</option>
                )}
              </select>
            </label>
            {mode !== 'reverse' && mode !== 'flag' && (
              <label>
                {mode === 'count'
                  ? 'Physically counted pieces'
                  : 'Quantity in pieces'}
                <input
                  name="quantity"
                  type="number"
                  step={1}
                  min={mode === 'count' ? 0 : 1}
                  max={2147483647}
                  required
                />
              </label>
            )}
            <label>
              Operational notes <textarea name="notes" maxLength={500} />
            </label>
            <p>
              Recorded at edit start: {basis?.on_hand ?? balance.on_hand}{' '}
              pieces. Counts and adjustments do not place holds.
            </p>
            <button>Review stock operation</button>
          </fieldset>
        </form>
      )}
      {pending && !busy && (
        <button onClick={() => void save(pending)}>
          Confirm existing operation
        </button>
      )}
      {review && (
        <Dialog
          title="Confirm stock operation"
          close={() => setReview(undefined)}
        >
          <p>
            {label(review.command.operation)}
            {review.result === undefined
              ? ''
              : ' · Resulting stock: ' + review.result + ' pieces'}
          </p>
          <button
            onClick={() => {
              const command = review.command;
              setReview(undefined);
              void save(command);
            }}
          >
            Confirm stock operation
          </button>
        </Dialog>
      )}
      <form
        className="actions"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const value = (key: string) =>
            String(data.get(key) ?? '').trim() || undefined;
          setFilter({
            type: value('type'),
            from: value('from'),
            to: value('to'),
            actor: value('actor'),
            sort: value('sort') ?? 'newest',
            offset: 0,
          });
        }}
      >
        <label>
          Movement type{' '}
          <select name="type">
            <option value="">All movements</option>
            {movementTypes.map((type) => (
              <option key={type} value={type}>
                {label(type)}
              </option>
            ))}
          </select>
        </label>
        <label>
          From (UTC) <input name="from" type="date" />
        </label>
        <label>
          To (UTC) <input name="to" type="date" />
        </label>
        {owner && (
          <label>
            Staff ID <input name="actor" maxLength={36} />
          </label>
        )}
        <label>
          History order{' '}
          <select name="sort">
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </label>
        <button>Filter movements</button>
      </form>
      {summary && (
        <p>
          Period totals in pieces: {summary.additions} added (
          {summary.production} produced), {summary.reductions} removed (
          {summary.damage} damaged, {summary.wastage} wasted, {summary.expiry}{' '}
          expired). {summary.countDiscrepancies} discrepant counts and{' '}
          {summary.reversals} reversals.
        </p>
      )}
      {owner && (
        <button onClick={() => void download()}>Export movement CSV</button>
      )}
      <Table
        heads={['Date', 'Type', 'Delta in pieces', 'Before', 'After', 'Detail']}
        rows={(history?.items ?? []).map((row) => [
          new Date(row.created_at).toLocaleString(),
          label(row.movement_type ?? row.pool_operation),
          String(row.delta_on_hand),
          String(row.previous),
          String(row.resulting),
          <button
            onClick={() =>
              void api
                .inventoryMovement(id, row.id)
                .then(setDetail, () =>
                  setError('Movement detail could not be loaded.'),
                )
            }
          >
            View movement
          </button>,
        ])}
      />
      <div className="actions">
        <button
          disabled={!filter.offset}
          onClick={() =>
            setFilter({ ...filter, offset: Math.max(0, filter.offset - 20) })
          }
        >
          Previous movements
        </button>
        <button
          disabled={history?.nextOffset == null}
          onClick={() => {
            if (history?.nextOffset != null)
              setFilter({ ...filter, offset: history.nextOffset });
          }}
        >
          Next movements
        </button>
      </div>
      {detail && (
        <div aria-label="Selected movement">
          <h4>Selected movement</h4>
          <p>
            {detail.id} · {detail.previous} → {detail.resulting} pieces
          </p>
          <p>
            {detail.reason}
            {detail.operation_notes && ' · ' + detail.operation_notes}
          </p>
          {detail.actor_id && <p>Staff {detail.actor_id}</p>}
          {detail.correlation_id && <p>Request {detail.correlation_id}</p>}
          {detail.corrects_movement_id && (
            <p>Corrects {detail.corrects_movement_id}</p>
          )}
        </div>
      )}
      {counts && counts.length > 0 && (
        <>
          <h4>Recent physical counts</h4>
          <Table
            heads={['Date', 'Recorded', 'Counted', 'Discrepancy', 'Notes']}
            rows={counts.map((count) => [
              new Date(count.created_at).toLocaleString(),
              String(count.recorded),
              String(count.counted),
              String(count.counted - count.recorded),
              count.notes,
            ])}
          />
        </>
      )}
    </section>
  );
}
