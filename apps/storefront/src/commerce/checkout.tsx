'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { guestContact, type GuestInput } from '@meloura/contracts';
import {
  currentCart,
  clearDemoBag,
  useCart,
  useBagReady,
  verifiedCart,
} from '../product/bag';
import { Field } from '../components/primitives';
import { Price } from '../components/catalogue';
import { Summary } from './cart';
import { totals } from './pricing';
import {
  capture,
  mockPayment,
  mockQuotes,
  paymentScenarios,
  sample,
  scenarios,
  type Outcome,
  type Scenario,
  type Quote,
} from './simulation';
import type { CartLine } from './pricing';
const labels: Record<keyof GuestInput, string> = {
  name: 'Full name',
  email: 'Email address',
  mobile: 'Mobile number',
  address: 'Address line 1',
  address2: 'Address line 2 (optional)',
  city: 'City',
  state: 'State or union territory',
  pin: 'PIN code',
  country: 'Country',
  instructions: 'Delivery instructions (optional)',
};
const blank: GuestInput = {
  name: '',
  email: '',
  mobile: '',
  address: '',
  address2: '',
  city: '',
  state: '',
  pin: '',
  country: 'India',
  instructions: '',
};
export function ReviewLines({ lines }: { lines: CartLine[] }) {
  return (
    <ul className="review-lines">
      {lines.map((l) => (
        <li key={l.variantId}>
          <span>
            {l.name}
            <small>
              {l.quantity} × {l.pieces}-piece pack
            </small>
          </span>
          <Price paise={l.pricePaise * l.quantity} />
        </li>
      ))}
    </ul>
  );
}
export function Checkout() {
  const ready = useBagReady();
  const cart = useCart(),
    router = useRouter();
  const [form, setForm] = useState(blank);
  const [errors, setErrors] = useState<
    Partial<Record<keyof GuestInput, string>>
  >({});
  const [scenario, setScenario] = useState<Scenario>('Multiple options'),
    [outcome, setOutcome] = useState<Outcome>('Success');
  const [quotes, setQuotes] = useState<Quote[]>([]),
    [selected, select] = useState<Quote['method']>('Local');
  const [busy, setBusy] = useState(false),
    [paying, setPaying] = useState(false),
    [message, setMessage] = useState(''),
    [review, setReview] = useState(false);
  const [binding, bind] = useState('');
  const signature = JSON.stringify(cart.lines);
  const quote =
    binding === signature
      ? quotes.find((q) => q.method === selected)
      : undefined;
  const lock = useRef(false),
    alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  function invalidate() {
    setQuotes([]);
    setReview(false);
    setMessage('');
  }
  function validate() {
    const result = guestContact.safeParse(form);
    const issues: typeof errors = {};
    if (!result.success) {
      for (const i of result.error.issues)
        issues[i.path[0] as keyof GuestInput] = i.message;
      document.getElementById('guest-' + Object.keys(issues)[0])?.focus();
    }
    setErrors(issues);
    return result;
  }
  async function requestQuote() {
    if (busy || !validate().success) return;
    invalidate();
    setBusy(true);
    setMessage('Loading simulated quotes…');
    const current = await verifiedCart();
    if (
      current.warnings.length ||
      JSON.stringify(current.lines) !== signature
    ) {
      setBusy(false);
      setMessage(
        'Review current bag prices and availability before requesting a quote.',
      );
      return;
    }
    await new Promise((r) => setTimeout(r, 250));
    if (!alive.current) return;
    try {
      const options = mockQuotes(scenario, Date.now());
      setQuotes(options);
      bind(signature);
      if (options[0]) select(options[0].method);
      setMessage(
        !options.length
          ? 'No simulated delivery option available.'
          : options[0].expires <= Date.now()
            ? 'Quote expired. Choose another scenario and refresh.'
            : 'Simulated quotes ready.',
      );
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function submit() {
    if (lock.current || !validate().success || !review) return;
    lock.current = true;
    setPaying(true);
    const live = await verifiedCart();
    if (
      !quote ||
      quote.expires <= Date.now() ||
      JSON.stringify(live.lines) !== binding ||
      live.warnings.length ||
      !live.lines.length ||
      totals(live.lines, quote.feePaise).payable === null
    ) {
      lock.current = false;
      setPaying(false);
      invalidate();
      setMessage('Bag or quote changed. Refresh the quote and review again.');
      return;
    }
    setMessage('Simulated payment pending…');
    const result = await mockPayment(outcome);
    if (!alive.current) return;
    if (
      result === 'Success' &&
      JSON.stringify(currentCart()) === JSON.stringify(live) &&
      quote.expires > Date.now()
    ) {
      capture(live.lines, quote);
      clearDemoBag();
      router.replace('/checkout/success');
      return;
    }
    lock.current = false;
    setPaying(false);
    setMessage(
      result === 'Success'
        ? 'Bag or quote changed. Review again.'
        : 'Simulated payment ' +
            result.toLowerCase() +
            '. Your bag is saved. You can retry.',
    );
  }
  if (!ready)
    return (
      <section className="commerce-loading">
        <h1>Demo checkout</h1>
        <p role="status">Loading shopping bag…</p>
      </section>
    );
  const totalOutOfRange = totals(cart.lines, quote?.feePaise).payable === null;
  if (!cart.lines.length || cart.warnings.length || totalOutOfRange)
    return (
      <section>
        <h1>Demo checkout</h1>
        <p>
          {totalOutOfRange
            ? 'Reduce bag quantities to continue.'
            : cart.warnings.length
              ? 'Review the updates to your bag before checkout.'
              : paying
                ? 'Opening demo confirmation…'
                : 'Your shopping bag is empty.'}
        </p>
        <a href="/cart">View shopping bag</a>
      </section>
    );
  return (
    <>
      <h1>Demo checkout</h1>
      <p>Use fictional details. Payment and delivery are simulated.</p>
      <div className="checkout-grid">
        <div>
          <fieldset
            disabled={busy || paying || review}
            className="checkout-fields"
          >
            <legend>Contact & delivery address</legend>
            <button
              onClick={() => {
                setForm({ ...sample });
                invalidate();
                setErrors({});
              }}
            >
              Use sample guest details
            </button>
            <div className="guest-fields">
              {(Object.keys(labels) as (keyof GuestInput)[]).map((k) => (
                <div key={k}>
                  <Field
                    label={labels[k]}
                    id={'guest-' + k}
                    readOnly={k === 'country'}
                    autoComplete="off"
                    type={
                      k === 'email' ? 'email' : k === 'mobile' ? 'tel' : 'text'
                    }
                    value={form[k]}
                    aria-invalid={!!errors[k]}
                    aria-describedby={errors[k] ? 'error-' + k : undefined}
                    onChange={(e) => {
                      setForm({ ...form, [k]: e.target.value });
                      invalidate();
                    }}
                  />
                  {errors[k] && <small id={'error-' + k}>{errors[k]}</small>}
                </div>
              ))}
            </div>
          </fieldset>
          <fieldset disabled={busy || paying || review}>
            <legend>Simulated delivery</legend>
            <label>
              Quote scenario
              <select
                value={scenario}
                onChange={(e) => {
                  setScenario(e.target.value as Scenario);
                  invalidate();
                }}
              >
                {scenarios.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <button onClick={requestQuote}>Get simulated quotes</button>
            {binding === signature &&
              quotes.map((q) => (
                <label className="choice" key={q.method}>
                  <input
                    type="radio"
                    name="delivery"
                    checked={selected === q.method}
                    onChange={() => select(q.method)}
                  />
                  {q.method} · mock fee <Price paise={q.feePaise} />
                </label>
              ))}
          </fieldset>
          <fieldset disabled={paying}>
            <legend>Simulated prepaid payment</legend>
            <label>
              Payment outcome
              <select
                value={outcome}
                onChange={(e) => setOutcome(e.target.value as Outcome)}
              >
                {paymentScenarios.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          </fieldset>
          {review ? (
            <section className="final-review">
              <h2>Final review</h2>
              <p>
                {form.name} · {form.email} · {guestContact.parse(form).mobile}
              </p>
              <p>
                {[
                  form.address,
                  form.address2,
                  form.city,
                  form.state,
                  form.pin,
                  form.country,
                ]
                  .filter(Boolean)
                  .join(', ')}
              </p>
              <p>{form.instructions}</p>
              <p>{quote?.method} simulated delivery · Prepaid simulation</p>
              <button
                disabled={paying}
                onClick={() => {
                  setReview(false);
                  setMessage('');
                }}
              >
                Edit details
              </button>{' '}
              <button
                className="primary-action"
                disabled={paying || !quote}
                onClick={submit}
              >
                Place simulated order
              </button>
            </section>
          ) : (
            <button
              className="primary-action"
              disabled={!quote || busy}
              onClick={async () => {
                if (busy || !validate().success) return;
                if (!quote || quote.expires <= Date.now()) {
                  invalidate();
                  setMessage('Quote expired. Refresh the quote.');
                  return;
                }
                setBusy(true);
                const latest = await verifiedCart();
                setBusy(false);
                if (
                  latest.warnings.length ||
                  JSON.stringify(latest.lines) !== binding
                ) {
                  invalidate();
                  setMessage('Review the current bag and refresh the quote.');
                  return;
                }
                setReview(true);
                setMessage(
                  'Review your details and total before placing the simulated order.',
                );
              }}
            >
              Review demo order
            </button>
          )}
          <p role="status">{message}</p>
        </div>
        <div>
          <ReviewLines lines={cart.lines} />
          <Summary lines={cart.lines} fee={quote?.feePaise} />
        </div>
      </div>
    </>
  );
}
