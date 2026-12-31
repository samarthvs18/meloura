# MÉLOURA M3 completion report

**Local M3 catalogue acceptance is GO.** Essential catalogue flows passed locally, including the focused Chromium, Firefox and WebKit reruns. **Hosted staging acceptance remains pending.** Read-only staging data verification passed independently of application runtime acceptance.

M3 builds the dynamic catalogue on PostgreSQL, enforced through the Hono API, with real admin authentication and private Storage. The storefront renders the public projection per request through Next.js and OpenNext. Transaction-backed revision signals reconcile open sessions and saved bags. Existing mock checkout verifies live catalogue eligibility while payment, shipping, inventory allocation and order creation stay outside this milestone.

## Milestone acceptance

| Status | Slice                          | Verified outcome                                                                                                                                                                               |
| ------ | ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| PASS   | M3.1 catalogue API             | Public and protected reads, search, filters and draft exclusion through the typed Hono client and Supabase repositories.                                                                       |
| PASS   | M3.2 storefront integration    | Live server-rendered catalogue, dynamic routes and bag reconciliation, including all twenty prices rendered from isolated fixtures.                                                            |
| PASS   | M3.3 product management        | Authorized staff creation, editing, duplication, stale writes, withdrawal and audit through Admin and the API.                                                                                 |
| PASS   | M3.4 variants and pricing      | Independent pack prices and arbitrary configured pack counts, including 4, 12 and 24 pieces in live Admin. The demo UI additionally tests 13 pieces.                                           |
| PASS   | M3.5 product media             | Actual private Storage upload, approval, order, alternative text, replacement and withdrawal, with controlled public image references.                                                         |
| PASS   | M3.6 merchandising             | Dynamic categories and curated collections, membership, positioning, cover security, and search and route integration.                                                                         |
| PASS   | M3.7 lifecycle and eligibility | Preview, readiness, publication, independent collection publication, unknown and unavailable states, suspend/resume, archive and private restoration.                                          |
| PASS   | M3.8 revisions and recovery    | Confirmed prerequisite from the M3.8 local packaged test and repeated live integration. Fresh API 23/61 ms median/P95 and an already-open page 8,864/8,903 ms across five local price changes. |

The approved local and hosted seed positions and prices were verified. Packs remain independently priced and inactive, and confirmed products remain drafts. The Chocolate Menu links the four products. Nut & Fruit Atelier remains an informational collection without fabricated offerings.

| Chocolate        | 1 piece | 2 pieces | 3 pieces | 6 pieces | 8 pieces |
| ---------------- | ------: | -------: | -------: | -------: | -------: |
| Ivory Pistachio  |     ₹25 |      ₹49 |      ₹95 |     ₹159 |     ₹215 |
| Hazel Amour      |     ₹25 |      ₹45 |      ₹85 |     ₹145 |     ₹189 |
| Midnight Biscoff |     ₹29 |      ₹59 |     ₹105 |     ₹189 |     ₹249 |
| The Rum Affair   |     ₹25 |      ₹45 |      ₹89 |     ₹155 |     ₹205 |

## Evidence and handoff

- [Integration test report and exact commands](../qa/M3.9-Integration-Test-Report.md) and [end-to-end test matrix](../qa/M3.9-End-to-End-Test-Matrix.md).
- [Security and credential scan](../qa/M3.9-Security-Verification.md), [performance measurements](../qa/M3.9-Performance-Report.md) and [accessibility and responsive evidence](../qa/M3.9-Accessibility-Report.md).
- [Defect register](../qa/M3.9-Defect-Register.md) and [separate hosted verification](../qa/M3.9-Hosted-Verification.md).
- [Catalogue management guide](../operations/Catalogue-Management-Guide.md) and [client demonstration guide](../operations/M3-Client-Demo-Guide.md).
- [M4 prerequisites](../backend/M4-Prerequisite-Assessment.md) and [outstanding business information](../business/Outstanding-Business-Information.md).

M3.9 added the report and operating documents above, local desktop/tablet/mobile evidence, a read-only staging verifier, a two-staff concurrency regression, a checkout no-order and no-stock-mutation assertion and browser test stabilization. No production application code, runtime dependencies, deployment or migrations changed during M3.9. The approved design's transactional checkout and full inventory workflow remain future scope. Hosted rollout, Linux CI, provider capacity and approved commercial inputs remain open. Rapid WebKit hard navigation during a storefront refresh remains a browser follow-up. The independent document checks passed.

Owner approval is required to start M4. Inventory model, actual stock, preparation and reservation rules, and order/cancellation decisions require owner input before their corresponding M4 workflows can be finalized.
