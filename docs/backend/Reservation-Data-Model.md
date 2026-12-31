# Reservation data model

```mermaid
erDiagram
  STOCK_RESERVATION ||--|{ STOCK_RESERVATION_LINE : snapshots
  STOCK_RESERVATION ||--|{ STOCK_RESERVATION_ALLOCATION : holds
  STOCK_RESERVATION ||--|{ STOCK_RESERVATION_EVENT : records
  INVENTORY_POOL ||--o{ STOCK_RESERVATION_ALLOCATION : supplies
  STOCK_RESERVATION ||--o{ INVENTORY_MOVEMENT : commits
```

`stock_reservations` remains the header. New rows use a trusted checkout UUID, scoped create key, canonical request, version, UTC-compatible timestamps and reconciliation indicator. Legacy variant/order rows retain their required shape. Allocations hold one positive piece quantity per pool, while commercial lines preserve product and variant IDs, product name, piece count, pack quantity, current variant version, INR unit price and subtotal in integer paise. Events preserve reasons, timestamps, correlations and command outcomes. Only commitment writes a physical inventory movement.

All children have restricted foreign keys. Existing order and payment schemas remain separate. Every new balance has a checked held counter, initialized to zero without changing physical stock. Future order attachment requires its own trusted commands and lifecycle rules.
