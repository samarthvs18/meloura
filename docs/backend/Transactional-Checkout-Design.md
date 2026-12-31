# Server-owned cart, checkout and order allocation

Reuse `carts` and `cart_items`. A customer owns the cart through a verified Supabase profile or random guest proof stored only as a server-side hash. Use approved secure cookie/session boundaries, expiry, CSRF protection for cookie writes and explicit CORS. Mutable requests carry a version and requested variant/quantity. The API resolves current independent prices and safe availability for each line. Reconcile removals and price changes with explicit review. Keep existing bag UX and migrate references as requested selections. The cart holds no inventory. Do not silently merge customer and guest carts or trust client totals.

```mermaid
sequenceDiagram
  participant U as Shopper
  participant A as Hono
  participant D as PostgreSQL
  participant P as Future payment integration
  U->>A: Owned cart, reviewed version and quote ID
  A->>D: Checkout RPC and scoped idempotency key
  D->>D: Recheck gates and quote, lock resources, save snapshots and hold
  D-->>A: Pending order and committed command receipt
  A-->>U: Pending order reference
  A->>P: Future durable payment initiation after commit
  P-->>A: Future independently verified payment result
  A->>D: Commit held stock once or record reconciliation
```

Validate customer and address inputs at the API boundary. The transaction verifies cart ownership/version, current publication and active variants, independent paise prices, current mapping, sufficient stock, and a server-stored quote bound to identity, normalized cart and address, channel, rules version and expiry. Recalculate totals and confirm buyer consent on price changes. Snapshot product/variant identities, names, SKU, pack size, quantity, unit and line totals, currency, applicable tax mode, discounts, delivery charge, address and policy. Lock and write the cart conversion, order, allocation and relevant history together. Once created, price, allocation and commercial snapshots are immutable outside approved adjustment records. Keep the separate order, inventory, payment and shipment state machines. Shiprocket later consumes approved packaging/address snapshots through a durable job and never allocates stock.

Future Razorpay provider calls occur after commit through durable initiation. Timeout becomes unknown, followed by provider lookup before retry. A verified server-side capture must match merchant/environment, order reference, amount and currency. Authorization and browser callbacks alone do not confirm. Deduplicate provider events and also enforce business-level single commit per order. Out-of-order or duplicate events cannot regress state. Amount mismatch goes to exception without fulfilment. A late capture after expiration goes to exception and refund review by default. Reallocation is allowed only under an approved policy using a new atomic allocation, current eligibility and exact snapshot obligations. No automatic substitution or extra charge.

| Situation                                                           | Proposed inventory outcome                                                                                                           |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Abandoned checkout, terminal payment failure or unpaid cancellation | Release active hold after ensuring capture is absent or following reconciliation policy.                                             |
| Paid cancellation before fulfilment                                 | Authorized separate custody and refund commands. Restore only inspected eligible units with evidence and an idempotent movement.     |
| Packed cancellation                                                 | Quarantine or approved conversion to sellable stock after inspection. Preserve packing and credit history.                           |
| Dispatched, delivered or returned goods                             | Shipment/refund transitions remain separate. No automatic sellable credit. Quarantine or dispose according to confirmed food policy. |
