# M3.1 public catalogue API

The endpoints use Supabase's public client and row-level security. Requests are uncached and require no account. Public cover references remain empty until collection media has an approved delivery model. Product images use opaque asset IDs suitable for the existing `GET /v1/media/public/:assetId` route. Storage bucket names and paths are backend-only. No fixtures are used as a fallback.

| Method | Route                                      | Inputs                                  | Success                                        |
| ------ | ------------------------------------------ | --------------------------------------- | ---------------------------------------------- |
| GET    | `/v1/catalogue/products`                   | Discovery query below                   | Product page                                   |
| GET    | `/v1/catalogue/products/:slug`             | Product slug                            | Product detail or 404                          |
| GET    | `/v1/catalogue/collections`                | `limit`, `offset`                       | Collection page                                |
| GET    | `/v1/catalogue/collections/:slug`          | Collection slug                         | Collection detail or 404                       |
| GET    | `/v1/catalogue/collections/:slug/products` | Product discovery except `collectionId` | Product page or 404 for unknown collection     |
| GET    | `/v1/catalogue/categories`                 | `limit`, `offset`                       | Published category identities and descriptions |
| GET    | `/v1/catalogue/featured`                   | `limit`, `offset`                       | Published, explicitly featured product page    |
| GET    | `/v1/catalogue/filters`                    | `limit`, `afterPieces`                  | Distinct eligible pack sizes and next key      |

Discovery accepts `search` (up to 80 characters, case-insensitive literal substring), `collectionId`, `categoryId` (UUIDs), `pieces` (positive integer), `minPaise`, `maxPaise` (inclusive exact integer paise), `availability` (`available` or `unavailable`), and `sort` (`display`, `name`, `recent`). The default sort is display order then ID. Collection product pages share discovery sort options. Unsupported, repeated or invalid parameters return 400. Pagination accepts `limit` 1–100 (default 20), and `offset` 0–10,000 (default 0). `nextOffset` is a continuation candidate for a full page. The next request may be empty.

The starting price is the lowest eligible variant price within the requested pack and price filters. The associated variants list contains eligible packs independently of those filters. An eligible variant is active, unarchived, priced, and attached to a published product. The purchase allocation and eligibility workflow is future work. Every current product reports `unavailable`; filtering for `available` returns an empty result. This preserves stock confidentiality and avoids implying that catalogue visibility or variant activation grants purchase access.

A product response contains its UUID, name, slug, description, nullable starting price, variants with exact INR paise, opaque media with alt/order/primary/dimensions, published collection IDs, and availability. A collection includes the informational flag, display position, featured flag and a nullable image. Child lists on a product are bounded at 100 each. The existing normalized PNG is the only implemented product image output.

```http
GET /v1/catalogue/products?pieces=12&minPaise=15000&limit=20
```

```json
{ "items": [], "limit": 20, "offset": 0, "nextOffset": null }
```

```http
GET /v1/catalogue/filters?afterPieces=8&limit=20
```

```json
{ "packSizes": [12, 19], "nextAfterPieces": null }
```

The shared decoder schemas are in `packages/contracts/src/catalogue-api.ts`. The typed consumer surface is `catalogueClient(apiClient(origin)).public`. Requests support cancellation and inherit the shared client timeout. HTTP errors include safe `error.code` and `error.requestId` fields. Typical errors are 400 invalid input, 404 unavailable record, 503 data service unavailable and 500 unexpected internal error. Public 404 responses cover unknown, draft and archived records uniformly.
