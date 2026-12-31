'use client';

import { sendGuestOrder } from './guest-order';
import type { OrderCommand } from '@meloura/contracts';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import {
  checkoutAddress,
  checkoutContact,
  checkoutSnapshot,
  guestCart,
  indianRegions,
  type CheckoutCommand,
  type CheckoutSnapshot,
} from '@meloura/contracts';

type Checkout = NonNullable<CheckoutSnapshot>;
const money = (paise: number) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    paise / 100,
  );
const base = (checkout: Checkout) => ({
  checkoutId: checkout.id,
  version: checkout.version,
  operationId: crypto.randomUUID(),
});

async function request(command?: CheckoutCommand) {
  const response = await fetch('/api/checkout', {
    cache: 'no-store',
    ...(command && {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(command),
    }),
  });
  if (!response.ok) throw new Error(String(response.status));
  return checkoutSnapshot.parse(await response.json());
}

const fields = {
  contact: [
    ['name', 'Full name', 'name'],
    ['email', 'Email', 'email'],
    ['mobile', 'Mobile', 'tel'],
  ],
  address: [
    ['recipient', 'Recipient name', 'shipping name'],
    ['mobile', 'Recipient mobile', 'shipping tel'],
    ['building', 'House, flat or building', 'shipping address-line1'],
    ['street', 'Street or locality', 'shipping address-line2'],
    ['line2', 'Address line 2', 'shipping address-line3'],
    ['city', 'City or town', 'shipping address-level2'],
    ['pin', 'PIN code', 'shipping postal-code'],
    ['landmark', 'Landmark', 'off'],
    ['instructions', 'Delivery instructions', 'off'],
  ],
} as const;
const optional = new Set(['line2', 'landmark', 'instructions']);

export function LiveCheckout() {
  const [checkout, setCheckout] = useState<CheckoutSnapshot>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [remaining, setRemaining] = useState<number | null>(null);
  const [agreed, setAgreed] = useState(false);
  const pending = useRef<CheckoutCommand | null>(null);
  const pendingOrder = useRef<OrderCommand | undefined>(undefined);
  const lock = useRef(false);
  const expiryAttempt = useRef<string | null>(null);
  const expiryAt = useRef(0);
  const apply = useCallback((value: CheckoutSnapshot) => {
    setCheckout(value);
    if (value?.reservation)
      expiryAt.current =
        performance.now() +
        Date.parse(value.reservation.expiresAt) -
        Date.parse(value.serverTime);
  }, []);
  const refresh = useCallback(async () => {
    try {
      apply(await request());
      setError('');
    } catch {
      setError(
        'Checkout is temporarily unavailable. Refresh to recover your progress.',
      );
    } finally {
      setLoading(false);
    }
  }, [apply]);
  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function send(command: CheckoutCommand) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      apply(await request(command));
      pending.current = null;
    } catch (failure) {
      const known =
        failure instanceof Error &&
        /^[0-9]{3}$/.test(failure.message) &&
        Number(failure.message) < 500;
      pending.current = known ? null : command;
      if (known && command.action === 'reconcile') {
        await refresh();
        return;
      }
      setError(
        known
          ? 'Checkout changed or an item or quote is unavailable. Refresh checkout and review your cart.'
          : 'The outcome is uncertain. Retry the last action to recover it.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  useEffect(() => {
    if (checkout?.status !== 'reserved' || !checkout.reservation) return;
    const tick = () =>
      setRemaining(
        Math.max(0, Math.ceil((expiryAt.current - performance.now()) / 1000)),
      );
    tick();
    const timer = window.setInterval(tick, 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [checkout]);
  useEffect(() => {
    if (
      checkout?.status !== 'reserved' ||
      !checkout.reservation ||
      remaining !== 0 ||
      expiryAttempt.current === checkout.reservation.id ||
      busy
    )
      return;
    expiryAttempt.current = checkout.reservation.id;
    void send({ action: 'reconcile', ...base(checkout) });
  });

  async function createOrder() {
    if (!checkout || lock.current) return;
    lock.current = true;
    setBusy(true);
    pendingOrder.current ??= { action: 'create', ...base(checkout) };
    try {
      const order = await sendGuestOrder(pendingOrder.current);
      if (!order) throw Error('Order unavailable');
      window.location.assign('/orders');
    } catch {
      setError(
        'Order creation could not be confirmed. Retry the same request or check your order status.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function start() {
    if (lock.current) return;
    try {
      const response = await fetch('/api/cart', { cache: 'no-store' });
      if (!response.ok) throw Error();
      const cart = guestCart.parse(await response.json());
      if (!cart?.ready) {
        setError(
          'Review and acknowledge your current bag before starting checkout.',
        );
        return;
      }
      await send({
        action: 'start',
        cartVersion: cart.version,
        operationId: crypto.randomUUID(),
      });
    } catch {
      setError('Your bag could not be validated. Try again.');
    }
  }

  function save(event: FormEvent<HTMLFormElement>, step: keyof typeof fields) {
    event.preventDefault();
    if (!checkout) return;
    const data = Object.fromEntries(new FormData(event.currentTarget));
    const parsed =
      step === 'contact'
        ? checkoutContact.safeParse(data)
        : checkoutAddress.safeParse({ ...data, country: 'IN' });
    if (!parsed.success) {
      setError(
        'Check these fields: ' +
          parsed.error.issues.map((issue) => issue.path[0]).join(', ') +
          '.',
      );
      event.currentTarget
        .querySelector<HTMLElement>(
          '[name="' + parsed.error.issues[0]?.path[0]?.toString() + '"]',
        )
        ?.focus();
      return;
    }
    if (step === 'contact') {
      void send({
        action: 'contact',
        ...base(checkout),
        contact: checkoutContact.parse(data),
      });
    } else {
      void send({
        action: 'address',
        ...base(checkout),
        address: checkoutAddress.parse({ ...data, country: 'IN' }),
      });
    }
  }

  return (
    <section className="live-checkout">
      <h1>Checkout</h1>
      <p>
        Local test checkout. Use synthetic details. Delivery estimates are
        simulated.
      </p>
      {loading && <p role="status">Loading checkout…</p>}
      {error && <p role="alert">{error}</p>}
      {pending.current && (
        <button
          disabled={busy}
          onClick={() => {
            if (pending.current) void send(pending.current);
          }}
        >
          Retry last action
        </button>
      )}
      {!busy && (
        <button onClick={() => void refresh()}>Refresh checkout</button>
      )}
      {!loading && !checkout && (
        <button
          disabled={busy || !!pending.current}
          onClick={() => void start()}
        >
          Start checkout
        </button>
      )}
      <p>
        <a href="/cart">Return to shopping bag</a> ·{' '}
        <a href="/orders">Check order status</a>
      </p>
      {checkout && (
        <div className="checkout-grid">
          <section aria-label="Checkout details">
            <fieldset disabled={busy || !!pending.current}>
              <legend>Checkout details</legend>
              {checkout.status === 'draft' && (
                <>
                  {(['contact', 'address'] as const).map((step) => (
                    <form
                      className="checkout-fields"
                      key={checkout.id + step}
                      onSubmit={(event) => save(event, step)}
                    >
                      <h2>
                        {step === 'contact'
                          ? 'Contact information'
                          : 'Delivery address'}
                      </h2>
                      {fields[step].map(([field, label, autocomplete]) => (
                        <label key={field}>
                          {label}
                          {optional.has(field) ? ' (optional)' : ' (required)'}
                          <input
                            name={field}
                            autoComplete={autocomplete}
                            required={!optional.has(field)}
                            type={
                              field === 'email'
                                ? 'email'
                                : field === 'mobile'
                                  ? 'tel'
                                  : 'text'
                            }
                            inputMode={field === 'pin' ? 'numeric' : undefined}
                            defaultValue={String(
                              (
                                checkout[step] as Record<string, string> | null
                              )?.[field] ?? '',
                            )}
                          />
                        </label>
                      ))}
                      {step === 'address' && (
                        <label>
                          State or union territory (required)
                          <select
                            name="region"
                            required
                            defaultValue={checkout.address?.region ?? ''}
                          >
                            <option value="">
                              Select a state or territory
                            </option>
                            {indianRegions.map((region) => (
                              <option key={region}>{region}</option>
                            ))}
                          </select>
                        </label>
                      )}
                      <button type="submit">Save {step}</button>
                    </form>
                  ))}
                  {checkout.cartChanged && (
                    <button
                      onClick={() =>
                        void send({ action: 'reconcile', ...base(checkout) })
                      }
                    >
                      Reconcile cart changes
                    </button>
                  )}
                  <button
                    disabled={
                      !checkout.contact ||
                      !checkout.address ||
                      checkout.cartChanged ||
                      !checkout.cart.ready
                    }
                    onClick={() =>
                      void send({ action: 'quotes', ...base(checkout) })
                    }
                  >
                    Get simulated delivery options
                  </button>
                  {checkout.quotes.map((quote) => (
                    <p key={quote.id}>
                      <button
                        aria-pressed={checkout.selectedQuote === quote.id}
                        onClick={() =>
                          void send({
                            action: 'select',
                            ...base(checkout),
                            quoteId: quote.id,
                          })
                        }
                      >
                        {quote.method === 'local'
                          ? 'Local delivery'
                          : 'Domestic shipping'}{' '}
                        · {money(quote.chargePaise)} (simulated)
                      </button>{' '}
                      {quote.estimate}
                    </p>
                  ))}
                  <label>
                    <input
                      type="checkbox"
                      checked={agreed}
                      onChange={(event) => setAgreed(event.target.checked)}
                    />{' '}
                    I understand this test holds stock temporarily and does not
                    place an order.
                  </label>
                  <button
                    disabled={
                      !agreed ||
                      !checkout.selectedQuote ||
                      checkout.cartChanged ||
                      !checkout.cart.ready
                    }
                    onClick={() =>
                      void send({
                        action: 'confirm',
                        acknowledgeSimulation: true,
                        ...base(checkout),
                      })
                    }
                  >
                    Confirm and hold stock
                  </button>
                </>
              )}
              {checkout.status === 'reserved' && (
                <section>
                  <h2>Stock reservation</h2>
                  <p role="status">
                    {checkout.reservation?.status === 'active' &&
                    !checkout.reservation.reconciliationRequired
                      ? 'Stock hold recorded.'
                      : 'Reservation status requires review.'}
                  </p>
                  {remaining !== null && (
                    <p aria-live="off">
                      Time remaining: {Math.floor(remaining / 60)}:
                      {String(remaining % 60).padStart(2, '0')}
                    </p>
                  )}
                  <button
                    onClick={() =>
                      void send({ action: 'reconcile', ...base(checkout) })
                    }
                  >
                    Check reservation status
                  </button>
                  {checkout.reservation?.status === 'active' &&
                    !checkout.reservation.reconciliationRequired &&
                    remaining !== 0 && (
                      <button onClick={() => void createOrder()}>
                        Create local simulated order
                      </button>
                    )}
                </section>
              )}
              {checkout.status === 'draft' || checkout.status === 'reserved' ? (
                <button
                  onClick={() =>
                    void send({ action: 'cancel', ...base(checkout) })
                  }
                >
                  Cancel checkout
                </button>
              ) : (
                <>
                  <p role="status">Checkout status: {checkout.status}.</p>
                  {(checkout.status === 'cancelled' ||
                    checkout.status === 'expired') && (
                    <button
                      disabled={busy || !!pending.current}
                      onClick={() => void start()}
                    >
                      Restart checkout
                    </button>
                  )}
                </>
              )}
            </fieldset>
          </section>
          <aside className="commerce-summary" aria-label="Checkout review">
            <h2>Checkout review</h2>
            {checkout.contact && (
              <p>
                {checkout.contact.name} · {checkout.contact.email} ·{' '}
                {checkout.contact.mobile}
              </p>
            )}
            {checkout.address && (
              <p>
                {checkout.address.recipient} · {checkout.address.building},{' '}
                {checkout.address.street}, {checkout.address.city},{' '}
                {checkout.address.region} {checkout.address.pin}
              </p>
            )}
            <ul>
              {checkout.cart.items.map((line) => (
                <li key={line.variantId}>
                  {line.name ?? 'Unavailable pack'} · {line.pieces} pieces ×{' '}
                  {line.quantity}
                  {line.pricePaise !== null && (
                    <>
                      {' '}
                      · {money(line.pricePaise)} per pack ·{' '}
                      {money(line.pricePaise * line.quantity)}
                    </>
                  )}
                  {!line.available && ' · unavailable'}
                </li>
              ))}
            </ul>
            {checkout.cart.subtotalPaise !== null && (
              <p>Merchandise subtotal {money(checkout.cart.subtotalPaise)}</p>
            )}
            {checkout.quotes
              .filter((quote) => quote.id === checkout.selectedQuote)
              .map((quote) => (
                <p key={quote.id}>
                  {quote.method === 'local'
                    ? 'Local delivery'
                    : 'Domestic shipping'}{' '}
                  {money(quote.chargePaise)} (simulated)
                </p>
              ))}
            <p>Final payable amount has not been established.</p>
            {(!checkout.cart.ready || checkout.cartChanged) && (
              <p role="status">
                Review current prices and availability in your bag.
              </p>
            )}
          </aside>
        </div>
      )}
    </section>
  );
}
