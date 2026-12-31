# MÉLOURA

Phase 0 development workspace for the customer storefront, admin SPA and shared HTTP API. The architecture baseline is [System Design v1.0](docs/architecture/Meloura-System-Design-v1.0.md). See the [runtime decision](docs/adr/0001-phase-0-runtime.md) for validation limits.

## Fresh clone

Use Node 24.24.0 and pnpm 10.34.10. If you use nvm, run the following from the repository root.

```sh
nvm install 24.24.0
nvm use 24.24.0
npm install --global pnpm@10.34.10
pnpm install --frozen-lockfile
pnpm dev
```

Stop the development servers with Ctrl+C. The three apps use loopback defaults and work without credentials or a running database.

| Application | Run independently     | Local address                   |
| ----------- | --------------------- | ------------------------------- |
| Storefront  | `pnpm dev:storefront` | http://localhost:3000           |
| Admin       | `pnpm dev:admin`      | http://localhost:5173           |
| Hono API    | `pnpm dev:api`        | http://127.0.0.1:8787/v1/health |

With the API running, visit `/products/phase-0` on the storefront to exercise request-time SSR, metadata, a static image and a fetch to the separate API. Use **Check API connection** in the admin to exercise browser CORS. Each placeholder remains usable when the API is offline.

## Configuration

The root .env.example lists the public settings. To override defaults, copy only the relevant app template and edit the resulting ignored file.

```sh
cp apps/storefront/.env.example apps/storefront/.env.local
cp apps/admin/.env.example apps/admin/.env.local
cp apps/api/.dev.vars.example apps/api/.dev.vars
```

Use an absolute HTTP(S) API origin. Restart dev servers after configuration changes. Set NEXT_PUBLIC_API_BASE_URL and VITE_API_BASE_URL before building for another environment. ALLOWED_ORIGINS is a comma-separated list of exact browser origins. Frontend environment prefixes publish their values. Server secrets belong in app-specific local bindings or environment-specific Worker secrets.

## Verification

```sh
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

Stop any manual dev servers before the browser tests. Playwright starts and stops all three servers. On a Linux CI machine use `pnpm exec playwright install --with-deps chromium`. Use `pnpm format` to apply Prettier.

| Independent build                                | Local artifact                      |
| ------------------------------------------------ | ----------------------------------- |
| `pnpm --filter @meloura/storefront build:worker` | `apps/storefront/.open-next/`       |
| `pnpm --filter @meloura/admin build`             | `apps/admin/dist/`                  |
| `pnpm --filter @meloura/api build`               | `apps/api/dist/` (Wrangler dry run) |

After building, run `pnpm dev:api` in one terminal and `pnpm preview:storefront` in another. Visit http://localhost:8771/products/phase-0 to exercise the packaged storefront in the local Worker runtime.

## Local Supabase

Docker is needed for this optional stack. Start Docker, then run the following from the workspace root. The first start downloads the CLI's container images. Local connection details come from `pnpm exec supabase status` and may include sensitive development keys.

```sh
pnpm db:start
pnpm db:types
pnpm db:stop
```

`pnpm db:reset` rebuilds the running project's **local database**, discarding its contents. Use it only on disposable development data. Migrations live under supabase/migrations and local seeds in supabase/seed.sql. Type generation writes packages/database/src/generated.ts after the CLI succeeds.

## Workspace map

- apps/storefront, apps/admin and apps/api own their runtime dependencies and configuration.
- packages/contracts owns public schemas. packages/api-client consumes them for browser and SSR calls.
- packages/database is reserved for generated types and server-side access. packages/design-tokens exports shared CSS. packages/config exports the strict TypeScript base.
- tests/integration covers the health contract and CORS. tests/e2e covers SSR and admin-to-API connectivity.
- .github/workflows/checks.yml defines clean Linux build and test checks. Hosted deployments require separate approval.

## Shop and collections

Visit [Shop](http://localhost:3000/shop) to search the menu and select a collection, pack size, price range or sort order. Filters are shareable; for example, [/shop?q=haz&pack=6](http://localhost:3000/shop?q=haz&pack=6) opens Hazel Amour at the six-piece price. The [collections index](http://localhost:3000/collections) links to the menu and editorial preview. Quick view is local and read-only.

Prototype routes set noindex. Set STOREFRONT_ORIGIN to the absolute storefront origin when a canonical host has been assigned. Canonical links then omit query parameters. See the [M1.4 implementation and screenshots](docs/design-system/M1.4-browsing.md).

## Product detail prototype

Open a chocolate from the shop, or try [Hazel Amour, six pieces](http://localhost:3000/products/hazel-amour?variant=hazel-amour-6). Quantity counts packs. The sample bag merges matching variants, with a prototype cap of 99 packs per line. Browser storage contains only variant identifiers and quantities. See the [M1.5 handoff](docs/design-system/M1.5-products.md).

## M1.6 simulated checkout

Add a pack from a product page or quick view, open **Bag**, and visit [/cart](http://localhost:3000/cart). Proceed to [/checkout](http://localhost:3000/checkout), choose **Use sample guest details**, request a simulated delivery quote, review the order and select a simulated payment outcome. The confirmation is temporary; a refresh shows a recovery link to the shop. The demo uses no payment credentials or provider accounts.

See the [M1.6 commerce handoff](docs/design-system/M1.6-commerce.md) for fixtures, architecture, test results and screenshots.

## M1.7 admin prototype

Run `pnpm dev:admin` and open [the admin workspace](http://localhost:5173/). Use **Switch role** for the synthetic Owner, Manager and Fulfilment sessions. Create or edit a product under **Products**, then use **Preview** to inspect its local presentation. Admin changes stay on the admin origin. See the [M1.7 handoff](docs/design-system/M1.7-admin.md) for scope, screenshots and verification.

## Prototype QA review

Use the [M1.8 release review](docs/qa/M1.8-release-review.md) for the local demonstration script, regression results, screenshots and remaining limitations. For another installed Playwright browser, set `QA_BROWSER=firefox` or `QA_BROWSER=webkit` before `pnpm test:e2e`.

## Pre-M2 environment

Run `pnpm db:start` and then `pnpm env:local` to populate ignored local app configuration directly from Supabase. Restart running developer servers to load the updated files. See the [environment inventory and runbook](docs/backend/Environment-Setup.md).

## M2.1 local connectivity

After starting Supabase and refreshing local configuration, use `pnpm test:supabase` for the read-only local integration suite. See the [connectivity runbook](docs/backend/M2.1-connectivity.md) for Worker readiness, client boundaries and type generation.

## M2.2 database schema

See the [local migration guide](docs/backend/Database-Migration-Guide.md) and [verification report](docs/backend/M2.2-Completion-Report.md). Run `pnpm test:db` against the migrated local stack to execute rollback-only schema tests.

## M2.3 data access

See the [repository architecture](docs/backend/M2.3-Data-Access-Architecture.md). Run `pnpm db:types:check` against local Supabase to verify generated types and `pnpm test:supabase` for the local-only repository and service tests.

## M2.4 security checks

Apply the local access migration using `pnpm exec supabase migration up --local`. Run `pnpm test:db` for rollback-only role and RLS assertions and `pnpm test:supabase` for real local Auth/Data API tests. See the [security architecture](docs/security/M2.4-Security-Architecture.md).

## M2.5 staff sign-in

The admin requires local Supabase Auth and TOTP. See the [staff and owner setup guide](docs/security/M2.5-Authentication-Architecture.md) before opening the workspace. CI and full browser regression now require the disposable local Supabase stack and generated local environment files.

## M2.6 local product media

Start local Supabase with `pnpm db:start`, apply pending local migrations with
`pnpm exec supabase migration up --local`, generate loopback environment files
with `pnpm env:local`, and start the apps with `pnpm dev`. Sign in to the admin
with a local owner or manager and TOTP, then open **Media → Local Storage
gallery**. The gallery requires an existing local database product.

Run `pnpm test:supabase tests/local/media.test.ts` to exercise the workflow
with disposable synthetic products and images. With the local API Worker
running on port 8787, set `MELOURA_TEST_MEDIA_WORKER=1` on that command to
exercise the same checks through the Worker. See the
[M2.6 media architecture and workflow](docs/backend/M2.6-Media-Storage-Architecture.md).

## M2.7 local confirmed catalogue

With local Supabase running and migrations applied, run `pnpm db:seed:catalogue`.
The initializer is safe to repeat and preserves later business edits. Run
`pnpm test:catalogue:seed` to check the fresh baseline before editing it.
See the [catalogue seed guide](docs/backend/M2.7-Catalogue-Seeding.md).

## Local M4.6 checkout

Run `pnpm db:start`, `pnpm exec supabase migration up --local` and `pnpm env:local`, then restart `pnpm dev:api` and `pnpm dev:storefront` with the storefront catalogue in live mode. Use only synthetic, published products with configured loose-piece stock and a permitted delivery channel. Add packs to the bag, open `/checkout`, then supply synthetic contact and address data and choose a simulated delivery option. Explicit confirmation holds local stock. Cancellation releases eligible stock and preserves the bag.

Checkout is disabled in hosted environments. See the [checkout recovery guide](docs/operations/Checkout-Recovery-Guide.md) for the safe local workflow and staging gate.

## Local M4.7 orders

Apply local migrations with `pnpm exec supabase migration up --local`. Complete the synthetic M4.6 checkout, then choose **Create local simulated order** while the reservation and quote remain valid. The guest status page recovers the order in the same browser session. Review the database-backed landing page and order details in the live admin at `/orders`. An authorized guest or staff member can cancel an eligible unpaid order. Confirmed prices and physical stock accounting use the existing catalogue and reservation services.

See the [local order guide](docs/operations/Order-Management-Guide.md) for the staging gate and recovery.

## Local M4.8 reservation expiry

Use the [processor runbook](docs/operations/Reservation-Processor-Runbook.md) to start the opt-in scheduled Worker and local clock. The default API process leaves automatic expiry disabled. Inspect the processor monitor under **Inventory** with an MFA-verified staff account.
