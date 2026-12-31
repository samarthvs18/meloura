# Order API contracts

Guest GET and POST use the same-origin storefront route `/api/order`; the Worker implements `/v1/cart/order` and scoped reads by UUID. The browser sends checkout identity and version to create or order ID and version to cancel. Mutations need operation IDs.

Admin endpoints under `/v1/admin/orders` provide server-side pagination, bounded reference-prefix search, status and simulated delivery filtering, chronological sorting, aggregate counts, redacted details with history, and permission-gated cancellation. Admin lists omit personal information. Responses use no-store. Hono returns correlation IDs and sanitized errors.
