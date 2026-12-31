# Stock reservation architecture

```mermaid
stateDiagram-v2
  [*] --> active: pending order and full allocation commit
  active --> committed: verified capture or approved confirmation
  active --> released: cancellation or final failure confirmed
  active --> expired: server deadline and eligible to release
  active --> active: payment uncertainty / reconciliation flag
  committed --> committed: commercial cancellation or custody adjustment via separate command
  expired --> expired: late capture / reconciliation flag
  released --> released: late capture / reconciliation flag
```

The hold has one UUID, an order, the cart/version, expiry, command receipt and immutable allocation lines. Payment attempts reference the order independently. Use the existing active, committed, released and expired labels. A separate reconciliation flag retains the actual custody state and explains why confirmation or cleanup is blocked. A committed hold cannot enter the ordinary release path. Replay returns the stored outcome. At the exact expiry boundary compare database time after acquiring locks. A browser countdown has display value only.

The provisional reservation point is the final checkout command, after validation and a valid quote. Browsing and bag edits create no holds. Fifteen minutes is a proposal, coordinated with future provider deadlines and business approval. Payment uncertainty can temporarily block release. Persist a bounded reconciliation deadline, alert on age, and require controlled release or incident resolution when it expires. Expiry releases allocations exactly once and records order state in the same transaction. A failed payment attempt with possible pending capture is not terminal evidence.

Prefer a bounded scheduled command via the existing Cloudflare Worker topology after M4.8 approval. Process due IDs in small batches, with transactional claim/recheck, database time and idempotent release. For concurrent schedulers, use a bounded reservation scan and claim rows using SKIP LOCKED only for job selection. Provider lookup is outside database locks and followed by a state/version recheck. Supabase Cron can call the same database-only expiry logic but would require separate environment validation. Opportunistic cleanup can supplement scheduling and must keep the same lock order. Record last success, backlog age and failure counts. Local tests do not establish hosted cost or scheduling behavior. [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) · [Supabase Cron](https://supabase.com/docs/guides/cron)
