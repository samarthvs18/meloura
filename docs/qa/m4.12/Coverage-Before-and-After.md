# Coverage comparison

The 138-case M4.11 baseline is reconstructed from the previous register and coverage artifacts. The 43 demo cases were rerun before adding tests. The final register uses the same distinct-scenario convention. Neither threshold is a substitute for the database and security evidence.

| Vitest V8        |  M4.11 |  M4.12 | Covered / total |
| ---------------- | -----: | -----: | --------------: |
| Statements       | 32.13% | 33.71% |     1828 / 5422 |
| Branches         | 23.26% | 25.46% |     1240 / 4870 |
| Functions        | 24.83% | 25.98% |      407 / 1566 |
| Lines            | 33.56% | 35.10% |     1729 / 4925 |
| API lines        | 80.27% | 80.62% |     1015 / 1259 |
| Storefront lines | 19.02% | 24.82% |      317 / 1277 |
| Admin lines      |  1.41% |  1.40% |       27 / 1930 |

The [V8 TSV](coverage.tsv) rounds to nearest hundredth. Console truncation accounts for 25.98 vs 25.99 and 35.10 vs 35.11. See the [uncovered locations](gaps.tsv). A larger admin denominator after lazy loading slightly reduced Vitest-only line coverage. The actual UI runs in a separate process.

## Critical branches

| API source                                        | Before | After |
| ------------------------------------------------- | -----: | ----: |
| authorization.ts                                  |  21/22 | 21/22 |
| cart.ts including checkout and guest order routes |  31/34 | 33/34 |
| checkout-delivery.ts                              |   7/10 | 10/10 |
| orders.ts                                         |  19/26 | 27/28 |
| reservation-processor.ts                          |  23/25 | 24/25 |

These five named API files moved from 101/117 (86.32%) to 115/119 (96.64%). This diagnostic sample exceeds 95%. It cannot establish 95% across all transactional code. Inventory, catalogue, shared schemas, UI, infrastructure and PostgreSQL have additional paths. No hard files were removed from overall measurement.

## Runtime evidence and decisions

Before new tests, [43 demo cases](runtime-before.tsv) registered 27.19% browser and 38.76% browser/SSR union storefront lines. Admin registered 15.08%. The [45-case demo after-run](runtime-demo-after.tsv) recorded 38.20% storefront union and 14.67% admin lines. The [combined live and demo run](runtime-after.tsv) reached 33.06% storefront browser, 44.00% SSR, 59.67% storefront union and 36.24% admin lines. The union uses matching source locations once. All instrumented cases passed with Turbopack. The initial webpack measurement repeatedly lost the open Quick view during live refresh. A cart warmup did not fix that. Reverting to the regular Turbopack dev runtime with a QA-only loader preserved the original assertion. Raw webpack after-runs were set aside before the final run. Broader live paths and different development bundlers make attribution of gains to tests alone invalid. See [collection protocol](Coverage-Instrumentation.md).

FAIL against the 85% overall target. No coverage exception granted. Priorities for further tests or explicit exception are privileged form errors and stale writes, checkout recovery after ambiguous results, membership and MFA changes during active work, partial expiry batches and recovery during managed outages. The scenario matrix covers SQL atomicity with explicit assertions. Counting SQL branches through JavaScript percentages would overstate confidence.
