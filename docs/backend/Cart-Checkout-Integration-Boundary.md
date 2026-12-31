# Cart checkout integration boundary

The readiness operation reprojects the current cart and checks ownership, price acknowledgement, catalogue availability and combined stock. It creates no order or reservation. Successful simulated checkout preserves the live cart. M4.6 can consume identity and version as preconditions, then must recompute prices, acquire stock and create records atomically under its own idempotency contract.
