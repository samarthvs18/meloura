# M4 final acceptance report

## Decision

**CONDITIONAL.** Core transactional commerce passed in the isolated local environment. PostgreSQL owns stock, guest carts, checkout, reservations, unpaid orders and lifecycle evidence. Staff catalogue edits and inventory operations work through the local applications without a redeploy. M4 retains separate gates for hosted acceptance, backup disaster recovery, commercial pricing, delivery and payments. No hosted migrations, schedules, deployments or provider actions ran.

The baseline reviewed M4.1 through M4.8 evidence, CI configuration and current migrations. The original catalogue remains independent per pack. The public catalogue reads approved dynamic data. The explicitly selected demo experience still uses fixtures. Delivery remains labelled simulation and the order payable total remains unset.

## Workflow evidence

- Staff MFA, dynamic catalogue, variants, storage uploads, collection and publication controls, physical counts and management screens passed the combined local integration and Chromium live regressions.
- The customer-to-admin browser run used live synthetic stock, a persisted guest cart and checkout, simulated delivery and an actual reservation and unpaid order. An owner changed the live synthetic price after purchase. Both views preserved the order snapshots, and the owner cancellation restored held pieces while on-hand stayed unchanged. The reservation history recorded exactly create and release. The audit recorded guest creation and staff cancellation. No payment or shipment row existed.
- The Chromium expiry run left the same kind of order unpaid. The independent local clock invoked the native scheduled Worker. Both open views showed expiry, and the monitor displayed a completed batch.
- The PostgreSQL suite verified the separate ₹498 three-product example, four packs and 18 pieces, across cart, checkout, reservation and order snapshots. A 20-piece combined hold fit, while a 21st piece was rejected. Replay, cancellation and expiry races, concurrent batch claims, payment-associated review, invalid ownership, physical conservation and forced partial-operation rollback were exercised.
- The browser path uses a two-pack order of ₹122.86. The exact ₹498 basket and three-product verified transaction were exercised by database-backed integration. A single end-to-end browser run combining the exact ₹498 mixed basket and every listed media/admin operation was not executed.
- A scoped logical restore copied synthetic order identity, purchased lines, hold and allocation projection into temporary relational tables in a separate PostgreSQL connection. It verified ₹498, 18 pieces and the original allocation links. Full application backup restoration, Auth/Storage and a real service outage drill remain open.
- A WebKit loopback probe received a Secure cookie header over HTTP but the browser stored no cookie. The new opt-in Playwright mode serves the local storefront over HTTPS, leaving cookie and CSRF controls unchanged. Full WebKit order and MFA acceptance then passed.

## Commands and outcomes

| Result     | Command or workflow                                                                                                                                                                                                   | Evidence                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| PASS       | `pnpm install --offline --frozen-lockfile --store-dir ~/Library/pnpm/store`                                                                                                                                           | Workspace lockfile verified                                                                                    |
| PASS       | `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`                                                                                                                                                       | Static checks and 50 unit tests                                                                                |
| PASS       | `pnpm db:types:check`, `pnpm test:db`, `pnpm exec supabase db lint --local --schema public --fail-on error`                                                                                                           | Generated types, role assertions and lint                                                                      |
| PASS       | `pnpm exec supabase db diff --local --schema public`                                                                                                                                                                  | Shadow migration replay, zero public drift                                                                     |
| PASS       | `MELOURA_TEST_CONFIRMED_CATALOGUE=1 pnpm test:supabase --maxWorkers=1`                                                                                                                                                | 19 tests across 14 files in 52.48 s                                                                            |
| PASS       | `MELOURA_M49_RESTORE=1 pnpm test:supabase tests/local/shared-reservations.test.ts --maxWorkers=1`                                                                                                                     | 1 test in 5.51 s, including the scoped logical restore                                                         |
| PASS       | `MELOURA_E2E_LIVE_ADMIN=1 MELOURA_E2E_LIVE=1 MELOURA_M42_SHARED_STOCK=1 MELOURA_M47_ORDERS=1 MELOURA_M49_ACCEPTANCE=1 MELOURA_M49_CAPTURE=1 pnpm test:e2e tests/e2e/live-catalogue-sync.spec.ts --workers=1`          | 1 Chromium staff cancellation scenario in 35.1 s                                                               |
| PASS       | `MELOURA_E2E_LIVE_ADMIN=1 MELOURA_E2E_LIVE=1 MELOURA_M42_SHARED_STOCK=1 MELOURA_M47_ORDERS=1 MELOURA_M48_EXPIRY=1 MELOURA_M48_AUTO=1 pnpm test:e2e tests/e2e/live-*.spec.ts tests/e2e/staff-auth.spec.ts --workers=1` | 10 Chromium tests in 1.5 min with the 5-second local clock                                                     |
| PASS       | `QA_BROWSER=firefox` and same M4.9 acceptance flags with `tests/e2e/live-catalogue-sync.spec.ts tests/e2e/staff-auth.spec.ts --workers=1`                                                                             | 2 passed in 42.0 s                                                                                             |
| FAIL       | Initial WebKit HTTP local run                                                                                                                                                                                         | Inventory setup wait and MFA verification timed out. Separate MFA and inventory WebKit retry passed in 10.4 s. |
| FAIL       | Isolated WebKit HTTP checkout retry                                                                                                                                                                                   | Cart write failed before order creation, with the Secure cookie absent on HTTP loopback                        |
| PASS       | [WebKit local HTTPS verification](../qa/M4.9-Browser-Compatibility-Report.md)                                                                                                                                         | Full order acceptance and staff MFA, 2 passed in 42.1 s                                                        |
| PASS       | `pnpm test:e2e --workers=1`                                                                                                                                                                                           | 40 demo tests in 47.4 s, 9 live-only skips                                                                     |
| PASS       | `pnpm test:catalogue:seed`                                                                                                                                                                                            | Rollback-only verification including expected duplicate rejection                                              |
| PASS       | `pnpm build`; local OpenNext preview on 8772                                                                                                                                                                          | Admin, Hono dry run, Next.js, OpenNext, private cache headers and Origin rejection                             |
| PASS       | Literal compiled output scan                                                                                                                                                                                          | 1,231 files, two configured confidential values and three synthetic PII markers, zero matches                  |
| NOT TESTED | Hosted state or actual remote CI, full disaster recovery, formal accessibility audit, commercial payments and shipments                                                                                               | Separate approvals and environment needed                                                                      |

## Performance and browser evidence

Chromium staff cancellation reached the guest in 9.1 s, Firefox in 8.8 s and WebKit HTTPS in 8.6 s. The scheduled Chromium expiry reached both open views in 9.8 s. Local checkout read median/P95 were 7.5/14.1 ms in the restore run. The 20-contender reservation test completed in 34 ms in that run. These numbers include local polling or transport where applicable. They do not establish hosted latency, throughput or Core Web Vitals.

[Staff cancellation](../qa/captures/m4.9/admin-cancelled-order.png) · [Mobile order status](../qa/captures/m4.9/mobile-cancelled-order.png)

## Changes, rollout and payment boundary

M4.9 changed the acceptance tests, localhost TLS test configuration and documentation. No production runtime code, dependencies, schema migrations, confirmed prices or actual business inventory changed. Existing mock and integration boundaries are documented in the [test plan](../qa/M4.9-Master-Test-Plan.md), [defect register](../qa/M4.9-Defect-Register.md) and [known limitations](../qa/M4.9-Known-Limitations.md).

The [staging plan](../operations/Staging-Deployment-Plan.md) documents read-only identity verification, separate forward migration and schedule approvals, safe fixture handling, and hosted recovery. The [outstanding business requirements](../business/Outstanding-Business-Requirements.md) and [M5 readiness report](../backend/M5-Payment-Integration-Readiness.md) cover payable totals, tax, hold timing, late payment decisions and test credential ownership. M5.1 requires explicit approval and should start with architecture and policy gates. Payment calls and commercial enablement remain disabled.

## Local cleanup and evidence index

PASS. Four original products and twenty variants remained. The final commerce check counted zero carts, checkouts, holds, orders, payments, shipments, active processor issues and overdue reservations. One synthetic staff account survived a failed run. After checking its local fixture identity and creation time, we removed only that account through local Auth and confirmed zero matching users. The temporary clock, scheduled Worker and production preview stopped. Local admin and API resumed on 5173 and 8787.

Changed files include `playwright.config.ts`, `tests/e2e/live-catalogue-sync.spec.ts`, `tests/local/shared-reservations.test.ts`, this report, both linked captures, the M4.9 QA reports and the linked operations, business and payment documents. No dependencies were added.

- [M4.9 accessibility report](../qa/M4.9-Accessibility-Report.md)
- [M4.9 browser compatibility](../qa/M4.9-Browser-Compatibility-Report.md)
- [M4.9 build verification](../qa/M4.9-Build-Verification.md)
- [M4.9 concurrency report](../qa/M4.9-Concurrency-Report.md)
- [M4.9 database verification](../qa/M4.9-Database-Verification.md)
- [M4.9 defect register](../qa/M4.9-Defect-Register.md)
- [M4.9 end-to-end test matrix](../qa/M4.9-End-to-End-Test-Matrix.md)
- [M4.9 inventory conservation](../qa/M4.9-Inventory-Conservation-Report.md)
- [M4.9 known limitations](../qa/M4.9-Known-Limitations.md)
- [M4.9 master test plan](../qa/M4.9-Master-Test-Plan.md)
- [M4.9 performance report](../qa/M4.9-Performance-Report.md)
- [M4.9 security and authorization](../qa/M4.9-Security-and-Authorization-Report.md)
- [M4.9 transaction recovery](../qa/M4.9-Transaction-Recovery-Report.md)
- [Commerce operations runbook](../operations/Commerce-Operations-Runbook.md)
