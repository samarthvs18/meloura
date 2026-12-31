# Local inventory API

All routes are under `/v1/admin/inventory`. The local development and test environment enables them. The Worker requires fresh staff authorization and MFA, applies no-store, and returns correlation IDs with sanitized errors.

| Method and path   | Behavior                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET `/catalogue`  | Existing typed product summary with bounded offset paging, name search and a configured/unconfigured filter. A configured result may refer to a historical ready-stock balance or production capacity. |
| GET `/pools/:id`  | Product status, optional loose balance, the first 100 non-archived pack requirements and the latest 20 pool movements.                                                                                 |
| POST `/pools/:id` | Owner or Manager only. Accepts `open`, `add`, `reduce` or `threshold`, a UUID operation key and reason. Updates require the expected balance version.                                                  |

Opening count can be zero. Additions and reductions require positive whole quantities. A null threshold removes the configured low-stock warning. Matching retries replay the stored receipt. Changed payload or stale version returns 409, invalid resulting balances return 422, and authorization failures return 401 or 403. A request with an uncertain response should retry the same key and payload.
