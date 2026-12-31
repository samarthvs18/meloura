# Pre-M5 verification and requirements traceability

Use a disposable local Supabase stack with migrations, confirmed seed, local-only Auth and Storage and generated development bindings as described in the [README](../../../README.md). Check that ports 3000, 5173 and 8787 are free before switching modes. Playwright may otherwise reuse a server in the wrong mode. Run serially. Never run the fixture suites against staging.

## Acceptance map

| Requirement               | Positive and boundary evidence                                                                                                         | Residual scope                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| M0 application isolation  | health, environment, nested SPA, strict types, production build                                                                        | Remote CI and remote cold starts                                 |
| M1 browse and interaction | home, shop, product, commerce, design-system and admin browser suites, axe on three views                                              | Screen reader, real devices and all modal states                 |
| M2 schema and ownership   | shadow replay, generated types, schema assertions, security, staff-auth, media                                                         | Full backup restore including identities and objects             |
| M3 dynamic data           | catalogue API, concurrency, lifecycle, merchandising, inventory and confirmed-catalogue suites                                         | Hosted cache propagation                                         |
| M4.1–3 physical count     | inventory-catalogue and live-inventory, owner and manager adjustments, fulfilment restrictions                                         | Business stock verification                                      |
| M4.4–6 guest commerce     | shared-reservations checks separate sessions, last piece, invalid ownership, stale prices, quote and rollback                          | Real delivery, sustained concurrent traffic                      |
| M4.7–8 order lifecycle    | cancellation and expiry branches of live-catalogue-sync, shared-reservations checks idempotency, payment-associated holds and recovery | Hosted cron and real processor outage                            |
| M4.9 recovery             | Temporary relational restore compares the ₹498 synthetic projection and allocation links                                               | Full cluster restoration and mixed basket in one browser session |

Tests exercise real PostgreSQL and synthetic users. Demo-only fixtures exercise visual states. The storefront blocks crawler access by default. Publishing a sitemap and indexing require separate launch review. Delivery remains simulated, orders remain unpaid and synthetic payment states exercise guards only.

## Runbook

```sh
pnpm install --frozen-lockfile
pnpm qa:quick
pnpm qa:coverage
pnpm audit --json
pnpm db:types:check
pnpm test:db
pnpm test:catalogue:seed
pnpm exec supabase db lint --local --schema public --fail-on error
pnpm exec supabase db diff --local --schema public
MELOURA_M49_RESTORE=1 MELOURA_TEST_CONFIRMED_CATALOGUE=1 pnpm test:supabase --maxWorkers=1
pnpm test:supabase tests/local/security.test.ts tests/local/staff-auth.test.ts --maxWorkers=1
pnpm qa:a11y
pnpm test:e2e --workers=1
# Separate terminal for the local scheduled handler
pnpm qa:expiry-worker
# In the original terminal
export MELOURA_E2E_LIVE_ADMIN=1 MELOURA_E2E_LIVE=1 MELOURA_M42_SHARED_STOCK=1 MELOURA_M47_ORDERS=1
MELOURA_M48_EXPIRY=1 pnpm test:e2e tests/e2e/live-*.spec.ts tests/e2e/staff-auth.spec.ts --workers=1
MELOURA_M49_ACCEPTANCE=1 pnpm test:e2e tests/e2e/live-catalogue-sync.spec.ts --workers=1
unset MELOURA_E2E_LIVE_ADMIN MELOURA_E2E_LIVE MELOURA_M42_SHARED_STOCK MELOURA_M47_ORDERS
MELOURA_QA_LOCAL=1 MELOURA_M49_RESTORE=1 MELOURA_TEST_CONFIRMED_CATALOGUE=1 pnpm qa:coverage --maxWorkers=1
pnpm build
```

Use `pnpm qa:local` for the fail-fast default local suite. The additional live modes, scheduled handler, audit, shadow replay and combined coverage above remain explicit. Run `pnpm test` for unit tests. Keep browser traces and raw service logs local because they may contain session data. Use [the HTTPS procedure](../M4.9-Browser-Compatibility-Report.md) for WebKit checkout.

## Access and privacy boundaries

| Identity          | Expected behavior                                     | Evidence source                     |
| ----------------- | ----------------------------------------------------- | ----------------------------------- |
| Guest             | Scoped cart, checkout and order, no staff permissions | shared-reservations, api-boundary   |
| Staff before MFA  | No privileged operations                              | staff-auth, security                |
| Owner and manager | Inventory operations subject to database permissions  | inventory-catalogue, live-inventory |
| Fulfilment        | Restricted screens and no stock adjustment            | live-inventory, security            |
| Worker            | Server-side lifecycle RPCs, no frontend service key   | schema grants and processor test    |

The API checks Auth identity, verified TOTP and the permission RPC. Authorization failures and dependency failures have separate responses. A navigation link alone conveys no privilege. This is a role sample. Exhaustive permission combinations, retention operations, hosted logs and every cache layer remain unverified.

## Compiled Worker and bounded timing sample

Start `pnpm dev:api` on 8787 after the browser suites have stopped. In separate terminals, run `pnpm --filter @meloura/storefront exec wrangler dev --port 8772 --inspector-port 9252 --ip 127.0.0.1` and `node scripts/qa-preview.mjs`. Each route gets a new mobile page. Assert HTTP status, the exact heading, horizontal fit and private response policy. A server can return HTTP 200 with an error boundary, so the heading check matters.

With the local expiry Worker on port 8789, the following recipe repeats the catalogue read sample. Keep this loop bounded and local.

```sh
node --input-type=module <<'JS'
const times = []
for (let batch = 0; batch < 10; batch++) {
  await Promise.all(Array.from({length: 4}, async () => {
    const start = performance.now()
    const response = await fetch('http://127.0.0.1:8789/v1/catalogue/products?limit=4', {redirect:'error'})
    await response.arrayBuffer()
    if (!response.ok) throw Error('Catalogue read failed')
    times.push(performance.now()-start)
  }))
}
times.sort((a,b)=>a-b)
console.log(times[19], times[37], times[39])
JS
```
