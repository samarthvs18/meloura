# 0002. Supabase as the authoritative business store

Accepted direction for M2.2, with integration deferred to M3 and checkout transactions to M4.

Store business records in one PostgreSQL database. Normal create, edit, price, media, category, collection, publish and archive operations change records through authenticated Hono commands. Routine content changes require no migrations, code edits, rebuilds or deployment. Existing browser fixtures remain isolated development data until the migration to API-backed repositories. Use request-time slug resolution, published-only discovery, and dynamic sitemaps. Design explicit alias redirects and coherent snapshot publication before releasing slug edits on published products.

Successful admin commands validate role and MFA, write records and audit in a transaction, and schedule invalidation after commit. Start with uncached reads during M3 functional verification. If public caching is introduced, test a proposed 60-second maximum propagation window across regions, including product changes, collection membership, withdrawals and homepage content. Prefer invalidation plus bounded TTL as a backstop. Checkout always revalidates price, inventory and quote on the server. Carts, orders, private customer data and admin reads never use shared public caches. Realtime is optional and requires a demonstrated need.

Variant balances and business-date capacity implement the approved baseline. Confirm whether each SKU is prepacked, shares individual-piece stock, is assembled from common stock, or uses made-to-order capacity. If pools are shared, introduce explicit pool membership and locked allocation before enabling sales. Never mirror shared units into multiple independently decrementable variant balances.

Preserve commercial snapshots and links when catalogue rows are archived. Browser accounts receive no table grants in M2.2. Introduce staff invitation, authorization, MFA, RLS and storage policies in their approved milestones before live writes.

M3 acceptance must cover creating, publishing, editing names/prices, arbitrary packs, media, dynamic collections and membership without redeploying; inventory availability, withdrawal, archive integrity, historic price protection, unauthorized mutations, refresh/restart durability and freshness. M4 must test concurrent allocations without oversell.
