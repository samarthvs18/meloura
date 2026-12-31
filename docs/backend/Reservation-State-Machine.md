# Reservation lifecycle

```mermaid
stateDiagram-v2
  [*] --> active: all pool allocations committed
  active --> released: trusted release
  active --> expired: due and safe expiry
  active --> committed: trusted pre-expiry commitment
  active --> active: flag uncertain outcome
  expired --> expired: flag late evidence
  released --> released: flag late evidence
```

Release and expiry return exactly the saved allocation. Commitment debits once and leaves a historical allocation. Terminal states reject ordinary transitions. A separate flag prevents automated decisions on uncertain stock. Order-linked holds also fail closed because order and payment rules are not yet active. Internal transitions serialize on the same locks. Replaying the exact key returns the previously recorded outcome, including after another valid state change.
