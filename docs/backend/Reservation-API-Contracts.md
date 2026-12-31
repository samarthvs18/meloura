# Reservation interfaces

Read routes require live staff authorization and MFA, and return no-store responses.

- `GET /v1/admin/inventory/pools/:id/reservations` filters by reservation UUID, status, UTC date or expiry, with bounded offset pagination. It returns held and available pieces and omits checkout identity.
- `GET /v1/admin/inventory/reservations/:id` returns immutable commercial lines, allocations and bounded history. It omits request keys and checkout identity.
- Trusted SQL only. `shared_stock_reservation_create` accepts a server-owned checkout scope, key, correlation, bounded lines and server-selected TTL. `shared_stock_reservation_transition` accepts the same trusted scope, reservation, action, command key, evidence and correlation. No HTTP write route is present.

SQLSTATE 22023 is invalid input, P0002 is unavailable or scope mismatch, 40001 covers stale prices, request conflict or blocked transition, and 23514 covers invalid eligibility, stock or invariants. A future public checkout contract must map these into stable safe errors. Staff read errors use the existing Hono convention.
