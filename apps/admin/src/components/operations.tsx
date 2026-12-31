import { useState, type ReactNode } from 'react';
import {
  adjust,
  contentDefaults,
  stages,
  transition,
  type Data,
  type Coupon,
  type Order,
} from '../repository';
import { Dialog, Field, Status, type Save } from './editor';
export const money = (p: number) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(p / 100);
export function Table({
  heads,
  rows,
}: {
  heads: string[];
  rows: ReactNode[][];
}) {
  return rows.length ? (
    <div className="table-wrap" tabIndex={0} aria-label="Scrollable table">
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j}>{v}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <p className="notice">No records to show.</p>
  );
}
export function Reports({
  data,
  full = false,
}: {
  data: Data;
  full?: boolean;
}) {
  const [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const orders = data.orders.filter(
    (o) => (!from || o.date >= from) && (!to || o.date <= to),
  );
  const revenue = orders
    .filter((o) => o.payment === 'captured')
    .reduce((n, o) => n + o.price * o.quantity, 0);
  const dates = [...new Set(orders.map((o) => o.date))].sort();
  return (
    <>
      <p className="notice">Synthetic operational data</p>
      {full && (
        <div className="actions">
          <Field label="From" type="date" value={from} set={setFrom} />
          <Field label="To" type="date" value={to} set={setTo} />
        </div>
      )}
      <div className="metrics">
        {Object.entries({
          Revenue: money(revenue),
          Orders: orders.length,
          Pending: orders.filter((o) => o.stage === 'confirmed').length,
          Products: data.products.length,
          'Stock attention': data.inventory.filter(
            (s) => s.available <= s.threshold,
          ).length,
          'Metadata incomplete': data.products.filter(
            (p) => !p.metadata.ingredients || !p.metadata.allergens,
          ).length,
        }).map(([k, v]) => (
          <div key={k}>
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <section>
        <h2>Sales & order trend</h2>
        {dates.map((date) => {
          const list = orders.filter((o) => o.date === date);
          const amount = list
            .filter((o) => o.payment === 'captured')
            .reduce((n, o) => n + o.price * o.quantity, 0);
          return (
            <p key={date}>
              {date} <meter min={0} max={Math.max(1, revenue)} value={amount} />
              {money(amount)} · {list.length} orders
            </p>
          );
        })}
        {!dates.length && <p>No orders in range.</p>}
      </section>
      <h2>Product and pack performance</h2>
      <Table
        heads={['Product', 'Pack', 'Packs sold']}
        rows={[...new Set(orders.map((o) => o.product + '|' + o.pieces))].map(
          (key) => {
            const [p, s] = key.split('|');
            return [
              p,
              s,
              orders
                .filter((o) => o.product === p && String(o.pieces) === s)
                .reduce((n, o) => n + o.quantity, 0),
            ];
          },
        )}
      />
      {full && (
        <>
          <h2>Order status distribution</h2>
          <Table
            heads={['Status', 'Orders']}
            rows={[...stages, 'cancelled'].map((s) => [
              s,
              orders.filter((o) => o.stage === s).length,
            ])}
          />
        </>
      )}
    </>
  );
}
export function Orders({
  orders,
  finance = true,
}: {
  orders: Order[];
  finance?: boolean;
}) {
  return (
    <Table
      heads={[
        'Order',
        'Demo customer',
        'Date',
        ...(finance ? ['Total'] : []),
        'Order status',
        'Payment',
        'Shipment',
      ]}
      rows={orders.map((o) => [
        <a href={'/orders/' + o.id}>{o.id}</a>,
        o.name,
        o.date,
        ...(finance ? [money(o.price * o.quantity)] : []),
        <Status value={o.stage} />,
        o.payment,
        o.shipment,
      ])}
    />
  );
}
export function OrderDetail({
  item,
  data,
  save,
  owner,
}: {
  item: Order;
  data: Data;
  save: Save;
  owner: boolean;
}) {
  const [note, setNote] = useState(item.notes),
    [error, setError] = useState('');
  const next = stages[stages.findIndex((s) => s === item.stage) + 1];
  const write = (o: Order, action: string) =>
    save(
      { ...data, orders: data.orders.map((x) => (x.id === o.id ? o : x)) },
      action,
      'order',
      o.id,
    );
  function move(state: Order['stage']) {
    try {
      setError('');
      void write(transition(item, state), state);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <p>Synthetic order · {item.name} · 1 Example Lane, Demo City</p>
      <Table
        heads={[
          'Product',
          'Pack size',
          'Packs',
          ...(owner ? ['Snapshot price', 'Total'] : []),
        ]}
        rows={[
          [
            item.product,
            item.pieces,
            item.quantity,
            ...(owner
              ? [money(item.price), money(item.price * item.quantity)]
              : []),
          ],
        ]}
      />
      <p>
        Order <Status value={item.stage} /> Payment{' '}
        <Status value={item.payment} /> Shipment{' '}
        <Status value={item.shipment} />
      </p>
      <Field label="Demo order note" value={note} set={setNote} />
      <div className="actions">
        <button onClick={() => write({ ...item, notes: note }, 'Update note')}>
          Save note
        </button>
        {item.stage !== 'cancelled' && next && item.payment === 'captured' && (
          <button onClick={() => move(next)}>Mark {next}</button>
        )}
        {owner && ['confirmed', 'preparing', 'packed'].includes(item.stage) && (
          <button onClick={() => move('cancelled')}>Cancel demo order</button>
        )}
        {owner && item.stage === 'cancelled' && item.payment === 'captured' && (
          <button
            onClick={() =>
              write(
                { ...item, payment: 'refund requested' },
                'Request demo refund',
              )
            }
          >
            Request demo refund
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      <h2>Status history</h2>
      <ul>
        {item.history.map((h, i) => (
          <li key={i}>{h}</li>
        ))}
      </ul>
    </>
  );
}
export function Inventory({
  data,
  save,
  editable,
}: {
  data: Data;
  save: Save;
  editable: boolean;
}) {
  const variants = data.products.flatMap((p) =>
    p.variants.map((v) => ({
      label: p.name + ' · ' + v.pieces + ' pc',
      id: v.id,
    })),
  );
  const [id, setId] = useState(variants[0]?.id ?? ''),
    [delta, setDelta] = useState(''),
    [reason, setReason] = useState(''),
    [threshold, setThreshold] = useState('0'),
    [mode, setMode] = useState('Unconfirmed'),
    [error, setError] = useState('');
  const stock = data.inventory.find((s) => s.id === id) ?? {
    id,
    available: 0,
    reserved: 0,
    threshold: 0,
    mode: 'Unconfirmed',
    history: [],
  };
  return (
    <>
      <p className="notice">
        Synthetic stock ledger. Unconfigured variants have no recorded stock.
      </p>
      <Table
        heads={[
          'Variant',
          'Available',
          'Reserved',
          'Threshold',
          'Production mode',
        ]}
        rows={variants.map((v) => {
          const s = data.inventory.find((x) => x.id === v.id);
          return [
            v.label,
            s?.available ?? '—',
            s?.reserved ?? '—',
            s?.threshold ?? '—',
            s?.mode ?? 'Unconfirmed',
          ];
        })}
      />
      {editable && (
        <div className="fields">
          <label>
            Variant
            <select value={id} onChange={(e) => setId(e.target.value)}>
              {variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
          <Field
            label="Adjustment"
            type="number"
            value={delta}
            set={setDelta}
          />
          <Field label="Reason" value={reason} set={setReason} />
          <Field
            label="Low-stock threshold"
            type="number"
            value={threshold}
            set={setThreshold}
          />
          <label>
            Stock mode
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              {[
                'Unconfirmed',
                'Ready stock',
                'Made to order',
                'Unavailable',
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <button
            onClick={async () => {
              try {
                if (
                  !id ||
                  !delta.trim() ||
                  !Number.isSafeInteger(Number(threshold)) ||
                  Number(threshold) < 0
                )
                  throw Error(
                    'Enter a valid variant, adjustment and threshold.',
                  );
                const next = {
                  ...adjust(stock, Number(delta), reason),
                  mode,
                  threshold: Number(threshold),
                };
                await save(
                  {
                    ...data,
                    inventory: [
                      ...data.inventory.filter((s) => s.id !== id),
                      next,
                    ],
                  },
                  'Adjust',
                  'inventory',
                  id,
                );
                setError('');
                setDelta('');
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Apply adjustment
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      <h2>Stock movements</h2>
      <ul>
        {stock.history.map((h, i) => (
          <li key={i}>{h}</li>
        ))}
      </ul>
    </>
  );
}
export function RecordForm<T extends Record<string, string>>({
  value,
  onSave,
  preview = false,
}: {
  value: T;
  onSave: (v: T) => void;
  preview?: boolean;
}) {
  const [draft, set] = useState(value);
  return (
    <>
      <div className="fields">
        {Object.keys(value).map((k) => (
          <Field
            key={k}
            label={k
              .replace(/([A-Z])/g, ' $1')
              .replace(/^./, (c) => c.toUpperCase())}
            value={draft[k]}
            set={(s) => set({ ...draft, [k]: s })}
          />
        ))}
        <button onClick={() => onSave(draft)}>Save changes</button>
      </div>
      {preview && (
        <article className="preview">
          <h2>{draft.heading}</h2>
          <p>{draft.tagline}</p>
          {/^\/(?!\/)/.test(draft.image) && (
            <img src={draft.image} alt="Hero preview" />
          )}
          <strong>{draft.cta}</strong>
          <p>{draft.banner}</p>
          <p>{draft.editorial}</p>
          <p>{draft.footer}</p>
        </article>
      )}
    </>
  );
}
export function Discounts({ data, save }: { data: Data; save: Save }) {
  const empty: Coupon = {
    code: '',
    kind: 'percent',
    value: 0,
    minimum: 0,
    maximum: 0,
    start: '',
    end: '',
    limit: 1,
    active: false,
  };
  const [c, set] = useState(empty),
    [error, report] = useState('');
  return (
    <>
      <Table
        heads={['Demo coupon', 'Type', 'Status', 'Edit']}
        rows={data.coupons.map((c) => [
          c.code,
          c.kind,
          c.active ? 'Active' : 'Inactive',
          <button onClick={() => set(c)}>Edit {c.code}</button>,
        ])}
      />
      <div className="fields">
        <label>
          Type
          <select
            value={c.kind}
            onChange={(e) => set({ ...c, kind: e.target.value })}
          >
            <option value="percent">Percentage</option>
            <option value="fixed">Fixed paise</option>
          </select>
        </label>
        {(
          [
            'code',
            'value',
            'minimum',
            'maximum',
            'start',
            'end',
            'limit',
          ] as const
        ).map((k) => (
          <Field
            key={k}
            label={k}
            type={k === 'start' || k === 'end' ? 'date' : 'text'}
            value={c[k]}
            set={(s) =>
              set({ ...c, [k]: typeof c[k] === 'number' ? Number(s) : s })
            }
          />
        ))}
        <label>
          <input
            type="checkbox"
            checked={c.active}
            onChange={(e) => set({ ...c, active: e.target.checked })}
          />
          Active
        </label>
        <button
          onClick={() => {
            if (
              !/^[A-Z0-9-]+$/.test(c.code) ||
              !c.start ||
              !c.end ||
              c.start > c.end ||
              ![c.value, c.minimum, c.maximum, c.limit].every(
                Number.isSafeInteger,
              ) ||
              c.minimum < 0 ||
              c.maximum < 0 ||
              c.limit < 1 ||
              c.value <= 0 ||
              (c.kind === 'percent' && c.value > 100)
            ) {
              report('Check the code, amount, dates and usage limit.');
              return;
            }
            report('');
            void save(
              {
                ...data,
                coupons: [...data.coupons.filter((x) => x.code !== c.code), c],
              },
              'Save',
              'coupon',
              c.code,
            );
          }}
        >
          Save demo coupon
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
export function Customers({ data }: { data: Data }) {
  const [name, set] = useState('');
  return (
    <>
      <Table
        heads={['Synthetic customer', 'Orders', 'Contact']}
        rows={[...new Set(data.orders.map((o) => o.name))].map((n) => [
          <button onClick={() => set(n)}>{n}</button>,
          data.orders.filter((o) => o.name === n).length,
          'guest@example.test',
        ])}
      />
      {name && (
        <Dialog title={name} close={() => set('')}>
          <Orders orders={data.orders.filter((o) => o.name === name)} />
        </Dialog>
      )}
    </>
  );
}
export const initialContent = contentDefaults;
