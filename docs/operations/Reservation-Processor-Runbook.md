# Reservation processor runbook

Apply migrations only to the local stack during this milestone. Start the opt-in Worker and the local clock in separate terminals.

```sh
pnpm exec supabase migration up --local
pnpm --filter @meloura/api exec wrangler dev --ip 127.0.0.1 --port 8787 --test-scheduled --var RESERVATION_PROCESSOR_MODE:local
pnpm dev:expiry
```

The clock defaults to 60 seconds. Set `MELOURA_EXPIRY_INTERVAL_SECONDS` between 5 and 3600 for synthetic tests. Set `MELOURA_EXPIRY_PORT` to the local scheduled Worker port if it differs from 8787. The Worker defaults to 10 records per batch and supports a bounded `RESERVATION_PROCESSOR_BATCH` between 1 and 25.

Inspect the Inventory processor panel after a tick. By default, a completed-batch age over three minutes is shown as stale. Diagnose Worker startup and database connectivity, then resume regular ticks. For a bounded native smoke check use Wrangler's local scheduled endpoint. Hosted triggers and capacity validation require separate approval. [Cloudflare scheduled trigger testing](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
