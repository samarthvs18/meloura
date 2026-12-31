# Inventory movement security

The API checks the actual Supabase identity, live staff role and MFA on each request. Owners and Managers record stock and physical counts. Only owners reverse, flag integrity incidents, filter by staff or export movement records. Fulfilment can read operational history with actor and correlation fields redacted. The transactional RPC checks current staff membership and privileged role again under the same lock. Direct browser balance or ledger editing remains denied. New count tables have RLS and no direct browser grants. Private responses use no-store.

CSV export is authenticated, bounded and escapes spreadsheet formula prefixes and quotation marks. Actor references are IDs only. The public check receives bounded selections and returns a boolean without exposing balance, movement, count, actor or order data.
