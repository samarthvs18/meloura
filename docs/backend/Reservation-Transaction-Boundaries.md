# Reservation transaction boundaries

```mermaid
sequenceDiagram
  participant T as Trusted backend
  participant D as PostgreSQL
  T->>D: Checkout scope, key, variants, quantities and reviewed prices
  D->>D: Lock, verify eligibility and prices, aggregate demand
  D->>D: Save header, snapshots, holds and event
  D-->>T: Saved command receipt
  T->>D: Later trusted release, expire, commit, or flag
  D-->>T: Saved transition receipt
```

One PostgreSQL transaction owns stock changes and durable event records. Availability revision triggers commit with the related balance changes. A failure leaves no orphan header, allocation or partial hold. No external call runs inside these transactions. Commitment alone adds a physical inventory movement.
