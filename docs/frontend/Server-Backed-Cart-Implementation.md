# Server-backed cart implementation

Live shopping surfaces share the client cart store. The store serializes writes, discards stale reads and keeps the exact failed command for explicit recovery. The header and quantity controls reflect the returned cart. Catalogue updates and cross-tab changes trigger a refetch; the browser only broadcasts an invalidation hint. The legacy bag appears as an optional import and remains in storage if import fails. Live totals, availability and price review come from the server. Demo mode still uses the prototype bag.
