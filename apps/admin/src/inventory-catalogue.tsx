import { ReservationProcessorPanel } from './reservation-processor';
import { InventoryReservations } from './inventory-reservations';
import { InventoryOperations } from './inventory-operations';
import { useEffect, useState, type FormEvent } from 'react';
import { inventoryPoolCommand } from '@meloura/contracts';
import { confirmedCatalogueWrite } from './catalogue-sync';
import { ApiError, apiClient, catalogueClient } from '@meloura/api-client';
import { Table } from './components/operations';
import { Dialog } from './components/editor';
import { adminBrowserClient } from './supabase';

const api = catalogueClient(
  apiClient(import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787', {
    token: async () =>
      (await adminBrowserClient().auth.getSession()).data.session?.access_token,
  }),
).admin;

type Filter = NonNullable<Parameters<typeof api.inventoryCatalogue>[0]>;
type Page = Awaited<ReturnType<typeof api.inventoryCatalogue>>;

export function InventoryCatalogue({
  revision,
  editable,
  owner,
}: {
  revision: number;
  editable: boolean;
  owner: boolean;
}) {
  const [selected, select] = useState<string>();
  return selected ? (
    <InventoryDetail
      key={selected}
      id={selected}
      revision={revision}
      editable={editable}
      owner={owner}
      close={() => select(undefined)}
    />
  ) : (
    <InventoryList revision={revision} select={select} />
  );
}

function InventoryList({
  revision,
  select,
}: {
  revision: number;
  select: (id: string) => void;
}) {
  const [filter, setFilter] = useState<Filter>({
    inventory: 'unconfigured',
    limit: 20,
    offset: 0,
    sort: 'name',
  });
  const [page, setPage] = useState<Page>();
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setPage(undefined);
    setError('');
    void api.inventoryCatalogue(filter, request.signal).then(
      (result) => {
        if (!request.signal.aborted) setPage(result);
      },
      (failure: unknown) => {
        if (request.signal.aborted) return;
        setError(
          failure instanceof ApiError && failure.status === 403
            ? 'Your staff role cannot view inventory.'
            : 'Inventory could not be loaded. Try again.',
        );
      },
    );
    return () => request.abort();
  }, [filter, retry, revision]);

  return (
    <section aria-label="Catalogue stock configuration">
      <ReservationProcessorPanel />
      <p>
        Count loose chocolates by product. Each pack uses its displayed piece
        count.
      </p>
      <form
        className="actions"
        onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          setFilter({
            ...filter,
            inventory:
              values.get('inventory') === 'configured'
                ? 'configured'
                : 'unconfigured',
            sort: values.get('sort') === 'recent' ? 'recent' : 'name',
            search: String(values.get('search') ?? '').trim() || undefined,
            offset: 0,
          });
        }}
      >
        <label>
          Product name
          <input name="search" maxLength={80} />
        </label>
        <label>
          Existing inventory records
          <select name="inventory" defaultValue="unconfigured">
            <option value="unconfigured">No recorded stock or capacity</option>
            <option value="configured">Recorded stock or capacity</option>
          </select>
        </label>
        <label>
          Sort products
          <select name="sort">
            <option value="name">Name</option>
            <option value="recent">Recently created</option>
          </select>
        </label>
        <button>Apply filters</button>
      </form>
      {error ? (
        <>
          <p role="alert">{error}</p>
          <button onClick={() => setRetry((value) => value + 1)}>Retry</button>
        </>
      ) : !page ? (
        <p role="status">Loading inventory catalogue…</p>
      ) : page.items.length === 0 ? (
        <p role="status">No products match these filters.</p>
      ) : (
        <Table
          heads={[
            'Product',
            'Publication',
            'Pack variants',
            'Loose stock',
            'Threshold',
            'Updated',
          ]}
          rows={page.items.map((product) => [
            <button type="button" onClick={() => select(product.id)}>
              {product.name}
            </button>,
            product.status,
            String(product.variantCount),
            product.looseStock
              ? product.looseStock.on_hand + ' pieces'
              : 'Unconfigured',
            product.looseStock?.low_stock_threshold?.toString() ?? '—',
            product.looseStock
              ? new Date(product.looseStock.updated_at).toLocaleString()
              : '—',
          ])}
        />
      )}
      {page && (
        <div className="actions">
          <button
            disabled={page.offset === 0}
            onClick={() =>
              setFilter({ ...filter, offset: Math.max(0, page.offset - 20) })
            }
          >
            Previous page
          </button>
          <button
            disabled={page.nextOffset === null}
            onClick={() => {
              if (page.nextOffset !== null)
                setFilter({ ...filter, offset: page.nextOffset });
            }}
          >
            Next page
          </button>
        </div>
      )}
    </section>
  );
}

type Detail = Awaited<ReturnType<typeof api.inventoryPool>>;
type Command = ReturnType<typeof inventoryPoolCommand.parse>;

function InventoryDetail({
  id,
  revision,
  editable,
  owner,
  close,
}: {
  id: string;
  revision: number;
  editable: boolean;
  owner: boolean;
  close: () => void;
}) {
  const [detail, setDetail] = useState<Detail>();
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [operation, setOperation] = useState<'add' | 'reduce' | 'threshold'>(
    'add',
  );
  const [pending, setPending] = useState<Command>();
  const [confirmation, confirm] =
    useState<Extract<Command, { quantity: number; version: number }>>();
  const [formVersion, setFormVersion] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const balance = detail?.balance;

  useEffect(() => {
    const request = new AbortController();
    void api.inventoryPool(id, request.signal).then(
      (record) => {
        if (!request.signal.aborted) setDetail(record);
      },
      () => {
        if (!request.signal.aborted)
          setError('Inventory detail could not be loaded.');
      },
    );
    return () => request.abort();
  }, [id, reload, revision]);

  async function save(command: Command) {
    setBusy(true);
    setError('');
    setMessage('');
    setPending(command);
    try {
      await api.adjustInventory(id, command);
      setPending(undefined);
      setFormVersion(undefined);
      setMessage('Inventory change saved.');
      setReload((value) => value + 1);
      confirmedCatalogueWrite();
    } catch (failure) {
      if (failure instanceof ApiError && (failure.status ?? 503) < 500) {
        setPending(undefined);
        setFormVersion(undefined);
        setReload((value) => value + 1);
        setError(
          failure.status === 409
            ? 'Stock changed or other inventory records exist. Review the latest stock before retrying.'
            : failure.status === 422
              ? 'The adjustment would put stock outside the allowed range.'
              : 'The stock change was rejected. Check your access and the entered values.',
        );
      } else {
        setError(
          'The save outcome is uncertain. Retry the same change to confirm it.',
        );
      }
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const count = String(values.get('quantity') ?? '');
    const input = count === '' ? null : Number(count);
    const data = {
      operation: balance ? operation : 'open',
      operationId: crypto.randomUUID(),
      reason: values.get('reason'),
      ...(balance
        ? {
            version: formVersion ?? balance.version,
            ...(operation === 'threshold'
              ? { threshold: input }
              : { quantity: input }),
          }
        : { quantity: input, threshold: null }),
    };
    const result = inventoryPoolCommand.safeParse(data);
    if (!result.success) {
      setError('Enter a valid whole piece count and a reason.');
      return;
    }
    if (result.data.operation === 'reduce') confirm(result.data);
    else void save(result.data);
  }

  return (
    <section aria-label="Loose stock details">
      <button onClick={close} disabled={busy || !!pending}>
        Back to inventory
      </button>
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {!detail ? (
        <button onClick={() => setReload((value) => value + 1)}>
          Reload inventory details
        </button>
      ) : (
        <>
          <h2>{detail.product.name}</h2>
          {balance ? (
            <p>
              {balance.on_hand} pieces on hand
              {balance.on_hand === 0
                ? ' · Out of stock'
                : balance.low_stock_threshold !== null &&
                    balance.on_hand <= balance.low_stock_threshold
                  ? ' · Low stock'
                  : ''}
              {balance.low_stock_threshold !== null &&
                ' · Threshold ' + balance.low_stock_threshold + ' pieces'}
            </p>
          ) : (
            <p>Loose stock has no verified opening count.</p>
          )}
          <a href={'/products/' + id}>View product and publication</a>
          <h3>Pack requirements</h3>
          <Table
            heads={['Pack', 'Pieces per pack', 'Packs from physical count']}
            rows={detail.variants.map((pack) => [
              pack.name,
              String(pack.piece_count),
              balance
                ? String(Math.floor(balance.on_hand / pack.piece_count))
                : 'Unknown',
            ])}
          />
          <p>
            Pack quantities draw from the same stock and cannot be added
            together.
          </p>
          {editable && detail.product.status !== 'archived' && (
            <form
              onSubmit={submit}
              onChange={() =>
                setFormVersion((current) => current ?? balance?.version)
              }
              key={balance ? 'adjust' : 'open'}
            >
              <fieldset disabled={busy || !!pending}>
                {balance && (
                  <label>
                    Stock action
                    <select
                      value={operation}
                      onChange={(event) =>
                        setOperation(event.target.value as typeof operation)
                      }
                    >
                      <option value="add">Add pieces</option>
                      <option value="reduce">Reduce pieces</option>
                      <option value="threshold">
                        Set or clear low-stock threshold
                      </option>
                    </select>
                  </label>
                )}
                <label>
                  {!balance
                    ? 'Verified opening count'
                    : operation === 'threshold'
                      ? 'Threshold in pieces (blank to unset)'
                      : 'Pieces'}
                  <input
                    key={operation}
                    name="quantity"
                    type="number"
                    min={!balance || operation === 'threshold' ? 0 : 1}
                    max={2147483647}
                    step={1}
                    required={!balance || operation !== 'threshold'}
                  />
                </label>
                <label>
                  Reason
                  <input
                    name="reason"
                    list="stock-reasons"
                    required
                    maxLength={240}
                  />
                  <datalist id="stock-reasons">
                    <option value="Verified opening count" />
                    <option value="Production addition" />
                    <option value="Restock" />
                    <option value="Wastage" />
                    <option value="Damage" />
                    <option value="Expiry" />
                    <option value="Count correction" />
                  </datalist>
                </label>
                <button>
                  {balance ? 'Save stock change' : 'Record opening count'}
                </button>
              </fieldset>
              {pending && !busy && (
                <button type="button" onClick={() => void save(pending)}>
                  Retry same change
                </button>
              )}
            </form>
          )}
          {confirmation && (
            <Dialog
              title="Confirm stock reduction"
              close={() => confirm(undefined)}
            >
              <p>
                Remove {confirmation.quantity} pieces from {detail.product.name}
                ?
              </p>
              <button
                type="button"
                onClick={() => {
                  confirm(undefined);
                  void save(confirmation);
                }}
              >
                Confirm reduction
              </button>
            </Dialog>
          )}
          {balance && (
            <InventoryReservations api={api} id={id} revision={revision} />
          )}
          {balance && (
            <InventoryOperations
              api={api}
              id={id}
              balance={balance}
              revision={revision}
              editable={editable && detail.product.status !== 'archived'}
              owner={owner}
              onSaved={() => setReload((value) => value + 1)}
            />
          )}
          <h3>Recent stock movements</h3>
          {detail.movements.length ? (
            <Table
              heads={['Date', 'Action', 'Change in pieces', 'Reason']}
              rows={detail.movements.map((movement) => [
                new Date(movement.created_at).toLocaleString(),
                movement.pool_operation,
                String(movement.delta_on_hand),
                movement.reason,
              ])}
            />
          ) : (
            <p>No stock movements recorded.</p>
          )}
        </>
      )}
    </section>
  );
}
