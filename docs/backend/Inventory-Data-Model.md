# Proposed inventory data model

```mermaid
erDiagram
  PRODUCT ||--o{ VARIANT : offers
  VARIANT ||--o{ CONSUMPTION_VERSION : configures
  CONSUMPTION_VERSION ||--|{ REQUIREMENT : defines
  POOL ||--o{ REQUIREMENT : supplies
  POOL ||--|| BALANCE : tracks
  POOL ||--o{ MOVEMENT : records
  CART ||--o{ ORDER : converts
  ORDER ||--o{ ORDER_ITEM : contains
  ORDER ||--o| RESERVATION : holds
  RESERVATION ||--|{ ALLOCATION : allocates
  ORDER_ITEM ||--o{ ALLOCATION : snapshots
  POOL ||--o{ ALLOCATION : supplies
```

| Entity                        | Proposed shape and constraints                                                                                                                                                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pool and materialized balance | UUID PK, unit kind (piece or finished pack), stable SKU or operational name, state, optional configured threshold, timestamps and bigint version. Unit and identity become immutable after usage. One balance per pool, with locking counters stored on that row or a strict one-to-one child. Missing verified opening count means unconfigured.              |
| Consumption version           | UUID PK, variant FK, version integer and activation date, one active version per variant by unique partial index. Ready stock requirements use version and pool as composite PK, positive integer units per pack. Reverse index on pool. Preserve historical versions. Apply graph changes as a command with full validation and current variant precondition. |
| Production capacity           | Keep existing unique variant/business-date buckets for individually scoped production. Treat dates as approved business timezone dates. Shared capacity or multi-component production needs an explicit future resource model. Do not mirror a shared capacity into several buckets.                                                                           |
| Movement                      | Evolve inventory_movements to pool FK and typed integer deltas, actor, reason, previous/result quantities, event ID, order/reservation links and correlation. Index pool and chronological key, plus linked order. Use unique event and line ordinal for multi-pool commands. Preserve legacy variant history.                                                 |
| Reservation                   | Proposed replacement contract for existing per-variant rows. UUID PK, unique order FK, cart FK and cart version, timestamps, state, optional reconciliation code, owner scope via order, operation receipt. Partial index on expiry and ID for active holds. Preserve existing state names and add a reconciliation flag.                                      |
| Allocation                    | UUID or composite PK. FK to reservation and order item, exact immutable mapping-version FK, positive integer pack quantity and consumption snapshot, pool or production date bucket FK with exclusive-or constraint, unique resource per reservation line. Historical held allocation doubles as order allocation after commitment.                            |
| Commercial entities           | Reuse carts, cart_items, orders, order_items, order_status_history, quote and integration records. Add cart version if needed and immutable product identity where existing line identifies only the variant. Order contact and quote snapshots stay private.                                                                                                  |

Amounts use integer paise with checked overflow and the existing safe JSON boundary. Pack size, packs ordered and consumption per pack are distinct. For weighted products, approve an immutable smallest integer unit such as grams before enabling a new unit type. No fractional piece conversions.

Retire rather than delete referenced pools, mappings and commercial entities. Restrict referenced deletions. Account removal can null the actor FK where current privacy policy permits, preserving non-PII audit context. Enable RLS on new tables by default with application reads and writes restricted as documented. Optional batches become separate lot balances only after an approved tracing model. See [migration plan](Inventory-Migration-Plan.md).
