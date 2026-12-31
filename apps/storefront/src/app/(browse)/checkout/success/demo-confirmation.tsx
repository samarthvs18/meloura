'use client';
import { useSyncExternalStore } from 'react';
import { lastReceipt } from '../../../../commerce/simulation';
import { ReviewLines } from '../../../../commerce/checkout';
import { Summary } from '../../../../commerce/cart';
const subscribe = () => () => {};
export default function Confirmation() {
  const receipt = useSyncExternalStore(subscribe, lastReceipt, () => null);
  return (
    <section className="confirmation">
      <h1>{receipt ? 'Demo order complete' : 'Demo confirmation'}</h1>
      <p>No real order has been placed.</p>
      {receipt ? (
        <>
          <p className="mock-ref">{receipt.ref}</p>
          <p>
            {receipt.quote.method} simulated delivery · Simulated prepaid
            payment successful
          </p>
          <ReviewLines lines={receipt.lines} />
          <Summary lines={receipt.lines} fee={receipt.quote.feePaise} />
        </>
      ) : (
        <p>No active confirmation in this session.</p>
      )}
      <a href="/shop">Continue shopping</a>
    </section>
  );
}
