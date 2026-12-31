# Inventory movements and reconciliation

Use the pool balance as the live lock target and an append-only journal as durable evidence. The command writes both in one PostgreSQL transaction, with no ordinary direct table updates. Record movement UUID, pool, operation and line index, signed on-hand and held deltas, committed custody change when applicable, reason, actor type and optional ID, database timestamp, correlation ID, order or reservation ID and previous and resulting balances. Pair related conversion movements by the same operation. Prevent duplicate writes using the scoped command receipt and unique movement identity.

Supported reason types include opening, production, restock, adjustment, waste, damage, expiry, conversion, hold, release, capture, custody handoff, approved restoration, and corrective reversal. A reversal refers to the original movement and is separately audited. The application role cannot amend existing journal rows.

Reconcile journal sums against balances, active allocation sums against held stock and committed allocations against custody. Reconciliation locks the affected resource before confirming drift, flags it unavailable for new purchase, and records evidence and a reason. Investigate logs, event receipts and custody before a versioned authorized correction. Never silently regenerate balances or delete historical events.

Batch identifier, manufacture date, expiry or best-before, quarantine and first-expiring-first-out allocation require operational confirmation. Require lot-level allocation before commercial launch if traceability or safe expiry operations depend on the exact batch shipped. Avoid guessing shelf life or regulatory obligations. FEFO needs date and batch tie-break ordering, quarantine exclusion and durable batch references.

## M4.3 implementation

M4.3 adds structured movement and correction metadata to the existing journal. M4.2 records remain readable and use their existing receipt version and resulting balance. Counts are separate evidence linked to a movement only when they change stock. Period totals are scoped by product pool and UTC date and use pieces. Export filters cap a response at 500 rows.
