# Ireland migration review

Authenticated read-only checks found Meloura (emnutbzxelwmbqpbyfep) healthy in eu-west-1. Its primary branch is labelled production and dedicated exclusively to staging. Seven versions match through 20261226000003. Four products, twenty variants, zero orders, zero Storage objects, zero public buckets and zero ordinary public tables without RLS. Database size was 14,038,707 bytes. This is not a comparison of deployed policy or function bodies.

Local PASS. The CLI shadow reconstruction of all 25 versions yielded an empty public schema diff. Run node scripts/qa-upgrade.mjs against the local Docker stack for a second test. It imports auth and storage definitions without records, builds seven versions in a disposable database, inserts a sentinel draft and applies the remaining 18, verifying draft retention and anonymous cancellation denial before deleting the clone. It never connects to hosted data. This does not simulate production volume or every legacy row.

Apply only after a seven-version schema comparison and a verified restore. Each file depends on the preceding prefix. All 18 use transactions. Function and grant changes can block concurrent DDL. Table alterations may acquire ACCESS EXCLUSIVE and index creation can block writers. Use a quiet window, bounded lock waits and stop on contention. No blanket purge identified. Unless stated otherwise no migration-time business DML is expected. A failed open transaction rolls back. Committed versions require reviewed forward repair. Function replacements inherit ACLs unless explicitly changed. The following inventory describes explicit DDL and access changes, with executable SQL linked for exact signatures.

## [20261227000001_catalogue_commands](../../../supabase/migrations/20261227000001_catalogue_commands.sql)

Base product and collection mutations require existing roles, product slugs and membership keys. Check stale versions. Removal commands can delete membership links when called. Reconcile links against audit snapshots.

- Relations touched — none.
- Functions defined or replaced — catalogue_pack_sizes, catalogue_command.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 4.

```sql
revoke all on function public.catalogue_pack_sizes(integer,integer) from public;
grant execute on function public.catalogue_pack_sizes(integer,integer) to anon,authenticated;
revoke all on function public.catalogue_command(uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_command(uuid,text,uuid,jsonb,text) to service_role;
```

## [20261227000002_variant_pricing](../../../supabase/migrations/20261227000002_variant_pricing.sql)

Variant commands and identity protection require unique SKUs and stable pack definitions. Existing rows receive identity protection. Check positions and price ranges before enabling writes. Preserve locked identities on repair.

- Relations touched — product_variants.
- Functions defined or replaced — protect_variant_identity, catalogue_variant_command.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — protect_variant_identity.
- Explicit privilege statements — 4.

```sql
grant select (display_position) on public.product_variants to anon,authenticated;
revoke all on function public.protect_variant_identity() from public,anon,authenticated;
revoke all on function public.catalogue_variant_command(uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_variant_command(uuid,text,uuid,jsonb,text) to service_role;
```

## [20261227000003_product_media_editor](../../../supabase/migrations/20261227000003_product_media_editor.sql)

Image edits depend on private normalized asset references. Compare parent IDs and archived mappings. Restore references and bytes together if publication is inconsistent.

- Relations touched — none.
- Functions defined or replaced — product_media_command.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 2.

```sql
revoke all on function public.product_media_command(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.product_media_command(uuid,uuid,text,jsonb,text) to service_role;
```

## [20261227000004_merchandising](../../../supabase/migrations/20261227000004_merchandising.sql)

Collection SEO and category assignments extend catalogue commands. Check nullable fields and slug collisions. Membership replacement may remove links during use. Rebuild from audited ordering.

- Relations touched — collections.
- Functions defined or replaced — catalogue_command.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 3.

```sql
grant select (seo_title,seo_description) on public.collections to anon,authenticated;
revoke all on function public.catalogue_command(uuid,text,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_command(uuid,text,uuid,jsonb,text) to service_role;
```

## [20261227000005_collection_covers](../../../supabase/migrations/20261227000005_collection_covers.sql)

Cover state and unique draft and published indexes require one parent collection per object. Restrictive foreign keys affect deletion. Restore private bytes before recovering approved references.

- Relations touched — collection_cover_assets.
- Functions defined or replaced — collection_cover_command, catalogue_collection_display_ids.
- RLS enabled — collection_cover_assets.
- Policies defined — visible_collection_cover.
- Trigger installation — none.
- Explicit privilege statements — 7.

```sql
revoke all on public.collection_cover_assets from public,anon,authenticated;
grant select (id, collection_id, width, height, alt) on public.collection_cover_assets to anon,authenticated;
grant select,insert,update on public.collection_cover_assets to service_role;
revoke all on function public.collection_cover_command(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.collection_cover_command(uuid,uuid,text,jsonb,text) to service_role;
revoke all on function public.catalogue_collection_display_ids(uuid,uuid,text,int,bigint,bigint,int,int) from public;
grant execute on function public.catalogue_collection_display_ids(uuid,uuid,text,int,bigint,bigint,int,int) to anon,authenticated;
```

## [20261227000006_merchandise_batch](../../../supabase/migrations/20261227000006_merchandise_batch.sql)

Batch merchandising depends on the previous group and membership commands. Check version conflicts and concurrent ordering. Replay only from a verified pre-change membership manifest.

- Relations touched — none.
- Functions defined or replaced — catalogue_add_members.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 2.

```sql
revoke all on function public.catalogue_add_members(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_add_members(uuid,uuid,text,jsonb,text) to service_role;
```

## [20261227000007_catalogue_lifecycle](../../../supabase/migrations/20261227000007_catalogue_lifecycle.sql)

Sales suspension defaults and publication readiness change product visibility. Compare eligibility and inventory for all existing packs. Withdraw affected records before restoring reviewed readiness rules.

- Relations touched — products, product_variants.
- Functions defined or replaced — catalogue_readiness, catalogue_variant_state, catalogue_public_availability, catalogue_lifecycle_command, catalogue_available_ids, catalogue_is_available, catalogue_lifecycle_counts.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 14.

```sql
revoke all on function public.catalogue_readiness(text,uuid) from public,anon,authenticated;
grant execute on function public.catalogue_readiness(text,uuid) to service_role;
revoke all on function public.catalogue_variant_state(public.products,public.product_variants,public.inventory) from public,anon,authenticated;
grant execute on function public.catalogue_variant_state(public.products,public.product_variants,public.inventory) to service_role;
revoke all on function public.catalogue_public_availability(uuid[]) from public;
grant execute on function public.catalogue_public_availability(uuid[]) to anon,authenticated,service_role;
revoke all on function public.catalogue_lifecycle_command(uuid,text,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.catalogue_lifecycle_command(uuid,text,uuid,text,jsonb,text) to service_role;
revoke all on function public.catalogue_available_ids(text,uuid,uuid,text,int,bigint,bigint,text,boolean,int,int) from public;
grant execute on function public.catalogue_available_ids(text,uuid,uuid,text,int,bigint,bigint,text,boolean,int,int) to anon,authenticated;
revoke all on function public.catalogue_is_available(public.products) from public,anon,authenticated;
grant execute on function public.catalogue_is_available(public.products) to service_role;
revoke all on function public.catalogue_lifecycle_counts() from public,anon,authenticated;
grant execute on function public.catalogue_lifecycle_counts() to service_role;
```

## [20261227000008_catalogue_revisions](../../../supabase/migrations/20261227000008_catalogue_revisions.sql)

Revision counters are seeded during migration. Trigger installation touches catalogue and media tables. Validate all domains and concurrent increment behavior. Repair counters with caches disabled.

- Relations touched — catalogue_revisions.
- Functions defined or replaced — mark_catalogue_change, catalogue_public_revision, catalogue_staff_revision.
- RLS enabled — catalogue_revisions.
- Policies defined — none.
- Trigger installation — catalogue_mark_products, catalogue_mark_packs, catalogue_mark_categories, catalogue_mark_collections, catalogue_mark_category_links, catalogue_mark_collection_links, catalogue_mark_photographs, catalogue_mark_assets, catalogue_mark_covers, catalogue_mark_inventory, catalogue_mark_capacity.
- Explicit privilege statements — 6.

```sql
revoke all on public.catalogue_revisions from public,anon,authenticated,service_role;
revoke all on function public.mark_catalogue_change() from public,anon,authenticated,service_role;
revoke all on function public.catalogue_public_revision() from public;
revoke all on function public.catalogue_staff_revision() from public,anon,authenticated;
grant execute on function public.catalogue_public_revision() to anon,authenticated,service_role;
grant execute on function public.catalogue_staff_revision() to service_role;
```

## [20261228000001_loose_chocolate_inventory](../../../supabase/migrations/20261228000001_loose_chocolate_inventory.sql)

Loose chocolate pools require canonical product and movement IDs. No opening stock inferred. Check for existing variant stock and capacity. Recover by audited corrective movements only.

- Relations touched — inventory_pools, inventory_movements.
- Functions defined or replaced — inventory_pool_command, catalogue_readiness, catalogue_variant_state.
- RLS enabled — inventory_pools.
- Policies defined — none.
- Trigger installation — catalogue_mark_loose_stock.
- Explicit privilege statements — 5.

```sql
revoke all on public.inventory_pools from public, anon, authenticated, service_role;
grant select on public.inventory_pools to service_role;
revoke insert, update, delete, truncate on public.inventory_movements from service_role;
revoke all on function public.inventory_pool_command(uuid,uuid,text,integer,integer,integer,text,uuid,text) from public,anon,authenticated;
grant execute on function public.inventory_pool_command(uuid,uuid,text,integer,integer,integer,text,uuid,text) to service_role;
```

## [20261228000002_exclusive_loose_stock](../../../supabase/migrations/20261228000002_exclusive_loose_stock.sql)

Exclusivity guards cover pool opening and legacy stock or capacity writes. Stop for mixed fulfilment models. Reconcile physical stock before any correction.

- Relations touched — none.
- Functions defined or replaced — guard_legacy_stock_with_loose_pool, guard_loose_fulfilment_model, guard_loose_pool_open.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — guard_legacy_balance_with_loose_pool, guard_legacy_capacity_with_loose_pool, guard_loose_fulfilment_model, guard_loose_pool_open.
- Explicit privilege statements — 3.

```sql
revoke all on function public.guard_legacy_stock_with_loose_pool() from public,anon,authenticated,service_role;
revoke all on function public.guard_loose_fulfilment_model() from public,anon,authenticated,service_role;
revoke all on function public.guard_loose_pool_open() from public,anon,authenticated,service_role;
```

## [20261229000001_inventory_operations](../../../supabase/migrations/20261229000001_inventory_operations.sql)

Counts, reconciliation flags and operational commands depend on pool history. Check existing movement types and balances. Retain immutable evidence. Correct through a reviewed ledger entry.

- Relations touched — inventory_pools, inventory_movements, inventory_counts.
- Functions defined or replaced — inventory_integrity, inventory_operational_command, inventory_pool_command, catalogue_variant_state, catalogue_shared_stock_shortage.
- RLS enabled — inventory_counts.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 8.

```sql
revoke all on public.inventory_counts from public,anon,authenticated,service_role;
grant select on public.inventory_counts to service_role;
revoke all on function public.inventory_integrity(uuid) from public,anon,authenticated;
grant execute on function public.inventory_integrity(uuid) to service_role;
revoke all on function public.inventory_operational_command(uuid,uuid,jsonb,text) from public,anon,authenticated;
grant execute on function public.inventory_operational_command(uuid,uuid,jsonb,text) to service_role;
revoke all on function public.catalogue_shared_stock_shortage(jsonb) from public;
grant execute on function public.catalogue_shared_stock_shortage(jsonb) to anon,authenticated,service_role;
```

## [20261229000002_inventory_operational_summaries](../../../supabase/migrations/20261229000002_inventory_operational_summaries.sql)

Operational summaries depend on count and movement semantics. Check grants and compare totals against the ledger. Replace inconsistent readers before exposing them.

- Relations touched — audit_logs.
- Functions defined or replaced — inventory_period_summary.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 2.

```sql
revoke all on function public.inventory_period_summary(uuid,date,date) from public,anon,authenticated;
grant execute on function public.inventory_period_summary(uuid,date,date) to service_role;
```

## [20261229000003_shared_stock_reservations](../../../supabase/migrations/20261229000003_shared_stock_reservations.sql)

Shared reservation lines, allocations and events relax legacy variant, order and quantity nullability and replace the movement constraint. Validate active holds, mutually exclusive shapes and movement types. Stop writes and reconcile allocations before repair.

- Relations touched — inventory_pools, stock_reservations, stock_reservation_lines, stock_reservation_allocations, stock_reservation_events, inventory_movements.
- Functions defined or replaced — shared_stock_reservation_create, shared_stock_reservation_transition, catalogue_readiness, inventory_pool_command, catalogue_variant_state, catalogue_shared_stock_shortage, inventory_operational_command.
- RLS enabled — stock_reservation_lines, stock_reservation_allocations, stock_reservation_events.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 7.

```sql
revoke insert, update, delete, truncate on public.stock_reservations from service_role;
revoke all on public.stock_reservation_lines,public.stock_reservation_allocations,public.stock_reservation_events
  from public,anon,authenticated,service_role;
grant select on public.stock_reservation_lines,public.stock_reservation_allocations,public.stock_reservation_events to service_role;
revoke all on function public.shared_stock_reservation_create(uuid,uuid,jsonb,uuid,integer) from public,anon,authenticated;
grant execute on function public.shared_stock_reservation_create(uuid,uuid,jsonb,uuid,integer) to service_role;
revoke all on function public.shared_stock_reservation_transition(uuid,uuid,uuid,text,text,uuid) from public,anon,authenticated;
grant execute on function public.shared_stock_reservation_transition(uuid,uuid,uuid,text,text,uuid) to service_role;
```

## [20261229000004_authoritative_guest_cart](../../../supabase/migrations/20261229000004_authoritative_guest_cart.sql)

Guest cart versions, price acknowledgement and receipts require compatible cart scopes. Check duplicate ownership and expirations. Never regenerate a committed operation key during recovery.

- Relations touched — carts, cart_items, cart_command_receipts.
- Functions defined or replaced — guest_cart_view, guest_cart_command.
- RLS enabled — cart_command_receipts.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 3.

```sql
revoke all on public.cart_command_receipts from public,anon,authenticated,service_role;
revoke all on function public.guest_cart_view(text),public.guest_cart_command(text,jsonb)
  from public,anon,authenticated;
grant execute on function public.guest_cart_view(text),public.guest_cart_command(text,jsonb) to service_role;
```

## [20261229000005_guest_checkout](../../../supabase/migrations/20261229000005_guest_checkout.sql)

Checkout and receipt tables depend on cart state and shared holds. Verify private data grants, status and reservation uniqueness. Reconcile orphan holds before retrying conversion.

- Relations touched — guest_checkouts, guest_checkout_receipts.
- Functions defined or replaced — guest_checkout_command.
- RLS enabled — guest_checkouts, guest_checkout_receipts.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 3.

```sql
revoke all on public.guest_checkouts,public.guest_checkout_receipts from public,anon,authenticated,service_role;
revoke all on function public.guest_checkout_command(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.guest_checkout_command(text,jsonb,uuid) to service_role;
```

## [20261229000006_guest_orders](../../../supabase/migrations/20261229000006_guest_orders.sql)

Order snapshots and history depend on checkout. A dynamic drop expects exactly one num_nulls check. Checkout status constraint is replaced and line commercial columns become nullable. Validate totals, statuses and old clients. Restore constraints only after backfill and audited reconciliation.

- Relations touched — orders, guest_checkouts, order_items, stock_reservations.
- Functions defined or replaced — local_order_view, guest_local_order, local_order_cancel, protect_local_order_snapshot.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — protect_local_order, protect_local_order_line.
- Explicit privilege statements — 5.

```sql
revoke all on function public.local_order_view(uuid,boolean),public.guest_local_order(text,jsonb,uuid) from public,anon,authenticated;
grant execute on function public.local_order_view(uuid,boolean),public.guest_local_order(text,jsonb,uuid) to service_role;
revoke all on function public.local_order_cancel(uuid,integer,uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.local_order_cancel(uuid,integer,uuid,uuid,uuid) to service_role;
revoke all on function public.protect_local_order_snapshot() from public,anon,authenticated;
```

## [20261230000001_reservation_processor](../../../supabase/migrations/20261230000001_reservation_processor.sql)

Processor runs and issues, candidate indexes and a terminal guard depend on orders and allocation evidence. Check overdue backlog and current payment indicators. Keep trigger scheduling disabled and reconcile exceptions before restarting.

- Relations touched — reservation_processor_runs, reservation_processor_issues, stock_reservations.
- Functions defined or replaced — process_reservation_expiry, reservation_processor_backlog, check_shared_terminal_allocations, local_order_cancel, guest_local_order.
- RLS enabled — reservation_processor_runs, reservation_processor_issues.
- Policies defined — none.
- Trigger installation — check_shared_terminal_allocations.
- Explicit privilege statements — 5.

```sql
revoke all on public.reservation_processor_runs,public.reservation_processor_issues from public,anon,authenticated,service_role;
grant select on public.reservation_processor_runs,public.reservation_processor_issues to service_role;
revoke all on function public.process_reservation_expiry(uuid,integer),public.reservation_processor_backlog() from public,anon,authenticated;
grant execute on function public.process_reservation_expiry(uuid,integer),public.reservation_processor_backlog() to service_role;
revoke all on function public.check_shared_terminal_allocations() from public,anon,authenticated;
```

## [20261231000001_cancel_staff_recheck](../../../supabase/migrations/20261231000001_cancel_staff_recheck.sql)

Cancellation replaces the existing five-argument function. Check owner, grants and exact signature. Advisory lock precedes a FOR SHARE membership lock. An active owner or refund-enabled manager is required for a non-null actor. Denial uses 42501. Null is reserved for trusted guest and expiry callers. Verify no public execution, role revocation under contention, one release and one history event. Disable cancellation on failure and forward-fix without reverting to the old missing authorization check.

- Relations touched — none.
- Functions defined or replaced — local_order_cancel.
- RLS enabled — none.
- Policies defined — none.
- Trigger installation — none.
- Explicit privilege statements — 0.
