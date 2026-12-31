'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  localOrder,
  type LocalOrder,
  type OrderCommand,
} from '@meloura/contracts';

export async function sendGuestOrder(command?: OrderCommand) {
  const result = await fetch('/api/order', {
    cache: 'no-store',
    ...(command && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
    }),
  });
  if (!result.ok) throw new Error('Order operation unavailable');
  return localOrder.nullable().parse(await result.json());
}
const rupees = (value: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    value / 100,
  );

export function GuestOrder() {
  const [order, setOrder] = useState<LocalOrder | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const pending = useRef<OrderCommand | undefined>(undefined);
  const refresh = useCallback(async () => {
    try {
      const current = await sendGuestOrder();
      if (
        pending.current?.action === 'cancel' &&
        current?.id === pending.current.orderId &&
        current.version > pending.current.version
      )
        pending.current = undefined;
      setOrder((previous) =>
        current &&
        previous?.id === current.id &&
        previous.version > current.version
          ? previous
          : current,
      );
      setError('');
    } catch {
      setError(
        'Order status is temporarily unavailable. Refresh to recover it.',
      );
    } finally {
      setBusy(false);
    }
  }, []);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !pending.current)
        void refresh();
    }, 10000);
    return () => clearInterval(timer);
  }, [refresh]);

  async function cancel() {
    if (!order || busy) return;
    pending.current ??= {
      action: 'cancel',
      orderId: order.id,
      version: order.version,
      operationId: crypto.randomUUID(),
    };
    setBusy(true);
    try {
      setOrder(await sendGuestOrder(pending.current));
      pending.current = undefined;
      setError('');
    } catch {
      setError(
        'Cancellation could not be confirmed. Refresh or retry to recover the result.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="confirmation">
      <h1>Order status</h1>
      <p>
        Local simulated order workflow. Payments and shipments are disabled.
      </p>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Checking order status…</p>}
      {!busy && !order && !error && (
        <p>No order was found for this guest session.</p>
      )}
      {order && (
        <>
          <h2 className="mock-ref">{order.reference}</h2>
          <p role="status">
            {order.status === 'draft' ? 'Recorded · Unpaid' : order.status}
          </p>
          <ul>
            {order.items.map((item, index) => (
              <li key={index}>
                {item.name} · {item.pieces} pieces × {item.quantity} ·{' '}
                {rupees(item.subtotalPaise)}
              </li>
            ))}
          </ul>
          <p>Merchandise subtotal {rupees(order.subtotalPaise)}</p>
          <p>
            Simulated {order.delivery.method} delivery ·{' '}
            {rupees(order.delivery.chargePaise)}
          </p>
          <p>
            Stock hold {order.reservation.status} ·{' '}
            {new Date(order.reservation.expiresAt).toLocaleString()}
          </p>
          <p>Final payable amount has not been established.</p>
          {order.status === 'draft' && (
            <button disabled={busy} onClick={() => void cancel()}>
              {pending.current ? 'Retry cancellation' : 'Cancel unpaid order'}
            </button>
          )}
        </>
      )}
      <button disabled={busy} onClick={() => void refresh()}>
        Refresh status
      </button>
      <a href="/shop">Continue shopping</a>
    </section>
  );
}
