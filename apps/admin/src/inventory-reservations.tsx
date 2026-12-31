import { useEffect, useState } from 'react';
import type { catalogueClient } from '@meloura/api-client';
import { Table } from './components/operations';

type InventoryApi = ReturnType<typeof catalogueClient>['admin'];
type Page = Awaited<ReturnType<InventoryApi['poolReservations']>>;
type Reservation = Awaited<ReturnType<InventoryApi['reservation']>>;
const timestamp = (time: string) => new Date(time).toLocaleString();

export function InventoryReservations({
  api,
  id,
  revision,
}: {
  api: InventoryApi;
  id: string;
  revision: number;
}) {
  const [filter, setFilter] = useState<{
    offset: number;
    status?: string;
    reservation?: string;
    from?: string;
    to?: string;
    expiresBefore?: string;
  }>({ offset: 0 });
  const [page, setPage] = useState<Page>();
  const [detailId, show] = useState<string>();
  const [detail, setDetail] = useState<Reservation>();
  const [listError, failList] = useState(false);
  const [detailError, failDetail] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    failList(false);
    setPage(undefined);
    void api.poolReservations(id, filter, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setPage(data);
      },
      () => {
        if (!controller.signal.aborted) failList(true);
      },
    );
    return () => controller.abort();
  }, [api, id, filter, revision]);
  useEffect(() => {
    if (!detailId) return;
    const controller = new AbortController();
    failDetail(false);
    setDetail(undefined);
    void api.reservation(detailId, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setDetail(data);
      },
      () => {
        if (!controller.signal.aborted) failDetail(true);
      },
    );
    return () => controller.abort();
  }, [api, detailId, revision]);
  return (
    <section aria-label="Stock reservations">
      <h3>Stock reservations</h3>
      <form
        className="actions"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          const value = (key: string) =>
            String(data.get(key) ?? '').trim() || undefined;
          const expires = value('expires');
          setFilter({
            offset: 0,
            status: value('status'),
            reservation: value('reservation'),
            from: value('from'),
            to: value('to'),
            expiresBefore: expires ? expires + 'T23:59:59.999Z' : undefined,
          });
        }}
      >
        <label>
          Reservation ID <input name="reservation" maxLength={36} />
        </label>
        <label>
          Reservation status{' '}
          <select name="status">
            <option value="">All statuses</option>
            <option>active</option>
            <option>committed</option>
            <option>released</option>
            <option>expired</option>
          </select>
        </label>
        <label>
          Created from (UTC) <input name="from" type="date" />
        </label>
        <label>
          Created through (UTC) <input name="to" type="date" />
        </label>
        <label>
          Expires by (UTC) <input name="expires" type="date" />
        </label>
        <button>Filter reservations</button>
      </form>
      {listError ? (
        <p role="alert">
          Reservations could not be loaded. Check the filters and try again.
        </p>
      ) : !page ? (
        <p role="status">Loading reservations…</p>
      ) : (
        <>
          <p>
            {page.heldPieces} pieces reserved · {page.availablePieces} pieces
            available before catalogue checks
          </p>
          <Table
            heads={['Reservation', 'Status', 'Created', 'Expires', 'Review']}
            rows={page.items.map((item) => [
              item.id,
              item.reconciliation_required
                ? item.status + ' · Reconciliation required'
                : item.status,
              timestamp(item.created_at),
              timestamp(item.expires_at),
              <button onClick={() => show(item.id)}>View reservation</button>,
            ])}
          />
          <button
            disabled={filter.offset === 0}
            onClick={() =>
              setFilter({ ...filter, offset: Math.max(0, filter.offset - 20) })
            }
          >
            Previous reservations
          </button>
          <button
            disabled={page.nextOffset === null}
            onClick={() => {
              if (page.nextOffset !== null)
                setFilter({ ...filter, offset: page.nextOffset });
            }}
          >
            Next reservations
          </button>
        </>
      )}
      {detailId && (
        <section aria-label="Reservation detail">
          <h4>Reservation detail</h4>
          <button onClick={() => show(undefined)}>
            Close reservation detail
          </button>
          {detailError ? (
            <p role="alert">The reservation detail is unavailable.</p>
          ) : !detail ? (
            <p role="status">Loading detail…</p>
          ) : (
            <>
              <p>
                {detail.status}
                {detail.reconciliation_required && ' · Reconciliation required'}
              </p>
              <Table
                heads={[
                  'Chocolate',
                  'Pieces per pack',
                  'Packs',
                  'Unit price in paise',
                ]}
                rows={detail.lines.map((line) => [
                  line.product_name,
                  String(line.pack_pieces),
                  String(line.pack_quantity),
                  String(line.unit_paise),
                ])}
              />
              <Table
                heads={['Pool', 'Allocated pieces']}
                rows={detail.allocations.map((allocation) => [
                  allocation.pool_product_id,
                  String(allocation.pieces),
                ])}
              />
              <Table
                heads={['Operation', 'Reason', 'Date']}
                rows={detail.events.map((event) => [
                  event.operation,
                  event.reason,
                  timestamp(event.created_at),
                ])}
              />
            </>
          )}
        </section>
      )}
    </section>
  );
}
