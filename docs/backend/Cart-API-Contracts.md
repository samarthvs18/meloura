# Cart API contracts

The browser reads `GET /api/cart` and sends strict JSON on `POST /api/cart`. The mock checkout refreshes the same server snapshot. Hono provides `GET /v1/cart`, `POST /v1/cart/commands` and `POST /v1/cart/validate` in local live mode. The shared contracts define nullable snapshots and add, set, remove, clear, acknowledge and import commands. Mutations carry a UUID operation ID, expected version and nullable cart identity. The snapshot includes expiry, line availability, current and acknowledged price, pack and piece counts, subtotal, shared shortage, review value and readiness.

Use a fresh snapshot after stale version or price errors. Retry an uncertain delivery with the exact same command. The browser API marks responses private and non-cacheable.
