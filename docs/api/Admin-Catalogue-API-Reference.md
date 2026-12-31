# M3.1 staff catalogue API

Every route requires an authenticated, active staff member with a verified TOTP factor, AAL2, and the permission below. Reads are available on the approved local and staging-connected API origins. Catalogue writes are enabled only in loopback development. The browser never receives service credentials.

| Method | Route under `/v1/admin`                | Permission          | Inputs and success                                             |
| ------ | -------------------------------------- | ------------------- | -------------------------------------------------------------- |
| GET    | `/products`                            | `catalogue.read`    | Product filters, paginated admin products                      |
| GET    | `/products/:id`                        | `catalogue.read`    | Product UUID, staff product detail                             |
| GET    | `/products/:id/variants`               | `catalogue.read`    | Product UUID and pagination, variants including retired packs  |
| POST   | `/products`                            | `catalogue.write`   | Create draft product, 201 with UUID                            |
| PATCH  | `/products/:id`                        | `catalogue.write`   | Changes and required `version`, 200 with UUID                  |
| POST   | `/products/:id/archive`                | `catalogue.publish` | Required `version`, 200 with UUID                              |
| POST   | `/products/:id/variants`               | `pricing.manage`    | Pack identity, size and independent paise price, 201 with UUID |
| PATCH  | `/variants/:id`                        | `pricing.manage`    | Pack changes and required `updatedAt`, 200 with UUID           |
| POST   | `/variants/:id/archive`                | `pricing.manage`    | Required `updatedAt`, 200 with UUID                            |
| GET    | `/collections`                         | `catalogue.read`    | Pagination, staff collections                                  |
| GET    | `/collections/:id`                     | `catalogue.read`    | Collection UUID, staff collection detail                       |
| GET    | `/collections/:id/products`            | `catalogue.read`    | Product filters except `collectionId`, staff product page      |
| POST   | `/collections`                         | `collection.manage` | Create draft collection, 201 with UUID                         |
| PATCH  | `/collections/:id`                     | `collection.manage` | Changes and required `updatedAt`, 200 with UUID                |
| POST   | `/collections/:id/archive`             | `collection.manage` | Required `updatedAt`, 200 with UUID                            |
| PUT    | `/collections/:id/products/:productId` | `collection.manage` | Explicit nonnegative `position`, 200 with collection UUID      |
| DELETE | `/collections/:id/products/:productId` | `collection.manage` | Both UUIDs, 200 with collection UUID                           |

Staff product search, sort and pagination use public bounds. Filters also accept `status`, `collectionId`, `availability`, and `inventory` (`configured` or `unconfigured`). Configured indicates that a non-retired variant has a balance matching its ready-stock model or capacity matching its made-to-order model. Counts, balances, reservations and capacity are withheld. Purchase eligibility is still unavailable. Staff variants include SKU, price, lifecycle, timestamp and configuration state. Product detail also exposes supported food metadata, version, opaque draft and published gallery references and collection IDs. The dedicated variants page includes archived rows; product summary children contain non-retired packs. Pagination and child caps are as documented in the public reference.

Create products with `name`, `slug` and optional `description`, `ingredients`, `allergens`, `shelfLifeDays`, `storageInstructions`, `composition`, `packaging` and `alcoholContent`. Optional metadata is nullable and can be explicitly cleared on update. Product metadata updates also accept `featured` and `position`. Create variants with `name`, `sku`, arbitrary positive `pieces` and `pricePaise` (integer or null). Variants start inactive; updates may deactivate and cannot activate. Create collections with `name`, `slug`, optional `description` and `informational`; updates can also set `featured` and `position`. Publication, restoration, media writes and stock changes use separate workflows. Published slugs stay fixed pending alias support. Archived records and historical references are retained.

```http
POST /v1/admin/products/7be66684-a300-4e12-8c78-877db8541164/variants
Content-Type: application/json

{"name":"Twelve-piece pack","sku":"SYNTHETIC-12","pieces":12,"pricePaise":17905}
```

```json
{ "id": "976e7058-89e8-418d-9053-c728dbabe000" }
```

HTTP statuses include 400 for malformed contracts, 401 for absent or invalid authentication, 403 for permission or MFA denial, 404 for unknown identifiers, 409 for stale revisions or uniqueness/relationship conflicts, 422 for database check constraints and 503 when dependencies are unavailable. Errors use `error.code` and `error.requestId`. Request bodies must use JSON and fit in 16 KiB. The typed consumer surface is `catalogueClient(apiClient(origin, { token })).admin`; method inputs and response parsers share the same schemas as the API.
