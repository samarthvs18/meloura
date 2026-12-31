# Database grants and policy inventory

All tables below are in public and have RLS enabled. Before M2.4 all browser ACLs were denied and there were no app policies. Any operation not specified is denied to anon/authenticated. Backend service DML remains available except for audit mutations. See the [exact grants and policy predicates](../../supabase/migrations/20261225000004_access_policies.sql), which enumerate readable and writable columns.

| Object               | Sensitivity and effective direct access                           |
| -------------------- | ----------------------------------------------------------------- |
| profiles             | Customer-owned; update name/phone only                            |
| staff_members        | Private RBAC; helper reads active caller only                     |
| addresses            | Customer-owned select/insert/update/delete; no owner reassignment |
| categories           | Published fields only                                             |
| collections          | Published fields only                                             |
| products             | Published fields only                                             |
| category_products    | Both endpoints published                                          |
| collection_products  | Both endpoints published                                          |
| product_variants     | Active priced variants of published products                      |
| product_images       | Published media with readable parent and linked variant           |
| carts                | Customer-owned read; guest scopes omitted                         |
| cart_items           | Parent-cart ownership read                                        |
| shipping_quotes      | Private business or operational data; no direct browser access    |
| orders               | Customer-owned non-draft summary; no address or provider details  |
| order_items          | Parent order ownership read; snapshot projection                  |
| order_status_history | Parent order ownership read; no internal reasons or actor         |
| order_access_tokens  | Private business or operational data; no direct browser access    |
| inventory            | Private business or operational data; no direct browser access    |
| production_capacity  | Private business or operational data; no direct browser access    |
| inventory_movements  | Private business or operational data; no direct browser access    |
| stock_reservations   | Private business or operational data; no direct browser access    |
| payment_orders       | Private business or operational data; no direct browser access    |
| payments             | Private business or operational data; no direct browser access    |
| refunds              | Private business or operational data; no direct browser access    |
| delivery_zones       | Private business or operational data; no direct browser access    |
| shipments            | Private business or operational data; no direct browser access    |
| shipment_events      | Private business or operational data; no direct browser access    |
| coupons              | Private business or operational data; no direct browser access    |
| coupon_redemptions   | Private business or operational data; no direct browser access    |
| homepage_sections    | Private draft/published JSON; validated Hono projection pending   |
| banners              | Enabled, in window, safe relative target                          |
| site_settings        | Private operational settings                                      |
| policy_documents     | Private pending approved public projection                        |
| webhook_events       | Private business or operational data; no direct browser access    |
| notification_outbox  | Private business or operational data; no direct browser access    |
| integration_jobs     | Private business or operational data; no direct browser access    |
| audit_logs           | Internal; service SELECT/INSERT only                              |

Existing public schema usage is retained for Supabase Data API routing. No new app sequences, views or materialized views. staff_has_permission is the only new function, executable by authenticated only among app roles. No business tables were added to Realtime. Default ACL changes are scoped to postgres-created public objects; explicit per-migration RLS and grants remain mandatory.
