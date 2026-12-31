# MÉLOURA — System Design Specification

**Version:** 1.0 (implementation baseline)  
**Date:** 24 December 2026  
**Audience:** Coding agent, developer, business owner  
**Status:** Proposed engineering baseline; implementation decisions below are actionable, but business-policy and provider-eligibility gates remain open.  
**Currency / region:** INR, India (proposed); verify operating city, legal entity and actual launch market.

> Build a production-minded artisanal chocolate e-commerce platform with two separately deployable web applications, a shared API and a single PostgreSQL source of truth. Preserve MÉLOURA's visual identity while giving owners direct control of products, stock, orders and storefront content. Aim for zero recurring infrastructure subscription cost during development and early launch; never trade payment or data integrity for a free tier.

## 0. Coding-agent operating instructions

Treat this file as the product and engineering specification. The intended deliverable is a real working monorepo, not a static mockup, generic Shopify clone, or simulated production checkout. Build incrementally; stop after each milestone with an executable system, tests and documentation. Do not provision accounts, add paid services, purchase domains, deploy live payment credentials or create real shipments without the owner's explicit approval.

- Start by inspecting the repository and existing files. Preserve existing working code if any. If empty, initialize the workspace described in §14.
- Use the decisions marked BASELINE without repeatedly asking. Business-specific UNCONFIRMED values are configuration, never fabricated customer-facing facts. Flag BLOCKER decisions before implementing the dependent live functionality; mock adapters and test fixtures are allowed.
- Use TypeScript strict mode, validated boundary inputs, versioned SQL migrations, generated database types and a shared API contract. Avoid untyped casts, hard-coded secrets, large dependencies, and client-only authorization. No microservices, Kubernetes, Redis or separate database per app in v1.
- Prototype with clearly marked fictional product data, prices and images. Do not publish claims about ingredients, allergens, shelf life, delivery times, actual products, taxes or availability until the business approves them.
- Never implement fake payment success or simulated shipping as a live flow. An environment with MOCK providers must be conspicuously labeled and incapable of production transactions. Production fails closed when required integration configuration is missing.
- Where this document intentionally specifies an internal contract, implement that contract. Verify current official provider documentation, API capabilities, credentials, signatures and commercial terms before writing live adapters; never guess external endpoint paths, signature schemes or response fields.
- At every milestone: build, lint, type-check, run relevant tests, document setup and decisions, provide a demo path, and list remaining blockers. Do not claim a launch is complete before the release checklist passes.
- Prefer local and staging environments until approval. Never put real customer data in fixtures, git, preview builds, logs or screenshots.

**First coding task:** scaffold the three apps and shared packages, implement a mock catalogue and a working branded storefront + basic admin, create a health endpoint and CI checks. Then replace mocks via the database and API milestones rather than building everything at once.

## 1. Product scope and decisions

### 1.1 Confirmed direction and provisional baseline

| ID | Decision | Status |
|---|---|---|
| D01 | Premium branded chocolate storefront with refined botanical imagery and subtle animations | Confirmed direction |
| D02 | Separate customer-facing website and owner/admin website; shared data and backend | Confirmed |
| D03 | Online payments and local immediate delivery plus interstate delivery | Confirmed direction |
| D04 | Minimize fixed cost; free-tier-first, one optional paid registered domain | Confirmed |
| D05 | Single repo, independently deployed Next.js storefront, React/Vite admin, Hono/Workers API | BASELINE; runtime spike required |
| D06 | PostgreSQL, Supabase Auth and Storage | BASELINE |
| D07 | Razorpay prepaid checkout; guest checkout first with authenticated account support phased in | BASELINE; onboarding open |
| D08 | One production/pickup location, hybrid ready stock + made-to-order capacity | BASELINE; owner confirmation needed |
| D09 | Fixed products, variants; structured CMS with fixed design layouts | BASELINE; owner confirmation needed |
| D10 | Staff approval before booking a shipment; Shiprocket Quick + Domestic adapters | BASELINE; API access and coverage open |
| D11 | No COD, configurable tax policy, no split-shipment checkout in v1 | BASELINE; owner confirmation needed |
| D12 | User-approved artwork, images and product facts; original logo retained | Confirmed direction |

### 1.2 User roles

- Visitor: browse published catalogue, collections, search, content and policies; use cart.
- Guest purchaser: submit delivery/contact details, receive a secure order access link, pay, view own receipt and track delivery.
- Registered customer (v1.1): authenticate, manage own addresses, view owned order history and wishlist. Schema should support nullable authenticated owner from launch.
- Owner: full administrative access, staff invitations, configuration, refunds, reporting and audit visibility.
- Manager: product/catalogue/content/inventory/order changes, dispatch; financial and refund permission only if explicitly granted.
- Fulfilment staff: order details required to pack/dispatch, shipment status; no pricing, CMS, staff or finance controls.

### 1.3 Release scope

**Launch v1 (P0):** responsive homepage, collection/shop pages, search/filter, product page with variants and food information, persist cart locally, guest checkout, server-side authoritative pricing, stock checks/reservations, hosted payment, order confirmation, secure guest tracking, local and national shipping quotes/bookings (subject to provider readiness), order notifications, invite-only admin MFA, catalogue editor, inventory adjustments, order/fulfilment management, limited refunds, fixed-template content manager, basic sales/exports, policy pages, backups, audit logs, deployment and security tests.

**v1.1 (P1):** optional customer accounts, saved addresses, reviews/wishlists, richer promotions, gift notes and scheduled slots, advanced analytics. Gift note can be enabled earlier if owner confirms; do not promise unavailable customization.

**v2 (P2):** build-your-own box, loyalty, corporate/bulk gifting, subscriptions, WhatsApp, multi-location inventory, split orders, real-time delivery map, advanced analytics. Explicitly out of v1 unless reprioritized.

### 1.4 Non-functional acceptance targets

| Quality | Target |
|---|---|
| Cost | ₹0 fixed subscription in dev and ideally initial launch; domain, transaction fees, shipping, taxes and packaging excluded; verify actual plans |
| Performance | Mobile LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1 at p75 where measurable; benchmark on real mobile and Worker limits |
| Availability | Graceful failed checkout, retryable external events, no promise of SLA on free plans |
| Data integrity | No oversell; no duplicate shipment/notification/payment fulfilment; immutable commercial snapshots |
| Security | HTTPS, least privilege, MFA for staff, RLS, validated API, signed webhooks, secret isolation, private tracking |
| Accessibility | WCAG 2.2 AA target: semantic controls, keyboard access, visible focus, contrast, alt text, reduced motion |
| SEO | Crawlable published product content, metadata, structured data, sitemap, canonical URLs and noindex for previews/admin |
| Recovery | Proposed RPO 24 h / RTO 4 h, subject to tested backup/restore and staffing; tune before launch |

## 2. High-level system design

### 2.1 Deployment topology

```text
CUSTOMER MOBILE / DESKTOP                 OWNER / STAFF
           |                                  |
   storefront.meloura.in*              admin.meloura.in*
   Next.js app + CDN                    React/Vite SPA
           |                                  |
           +---------- HTTPS REST ------------+
                           |
                    api.meloura.in*
                  Hono / Cloudflare Worker
        +------------------+----------------------+
        | Identity / catalogue / inventory        |
        | Pricing / orders / content / reporting  |
        | Payments / shipping / notifications     |
        +------------------+----------------------+
                           |
        +------------------+----------------------+
        |                  |                      |
   Supabase Auth      PostgreSQL + RLS      Supabase Storage
   identities         transactional data     approved images
                           |
                Integration adapters (server-only)
              /                  |                 \
       Razorpay           Shiprocket Quick /      Resend
       hosted payments    Domestic delivery       email
              \                  |                 /
                  Verified webhooks / reconciliation
                           |
                 Durable inbox + outbox + cron
```

*Hostnames are examples, not reserved addresses. Use root meloura.in or www for storefront if available. Development can use provider subdomains; no two-domain purchase required.*

Cloudflare edge provides TLS, caching and static assets. The Storefront is publicly reachable; admin is separately deployed with noindex and optionally Cloudflare Access, but authorization is enforced on the API. All business writes flow through the shared API. Supabase handles Auth and object storage; no privileged key or SQL credentials reach either browser. The applications are independent deployments but share compatible versioned contracts.

### 2.2 Framework and library choices

| Layer | Technology / rationale |
|---|---|
| Storefront | Next.js App Router, TypeScript, Tailwind; SSR or hybrid rendering for current catalogue SEO |
| Admin | React + Vite, TypeScript, Tailwind, shadcn/ui, TanStack Query, React Hook Form, Recharts |
| Shared API | Hono on Cloudflare Workers; Web-standard fetch, Web Crypto, lightweight handlers |
| Persistence | Supabase PostgreSQL, supabase-js and transactional Postgres RPCs; avoid assuming long-running TCP pools in Worker |
| Auth / assets | Supabase Auth, Storage; public bucket for approved product/brand assets; signed or private uploads before publish |
| State / validation | Zustand or small React context for local cart; TanStack Query for server state; Zod for DTOs |
| Styling / motion | CSS custom properties, Motion and purposeful SVG/CSS animations |
| Integration | Razorpay hosted checkout; Shiprocket Quick and Domestic separately; Resend mail |
| Dev / QA | pnpm workspace, Node LTS, GitHub, Vitest, Playwright, SQL migration + integration tests, Wrangler |
| Hosting | Storefront Worker adapter; admin static Pages or Worker static assets; API Worker; no paid dependency by default |

**Deployment spike (mandatory):** pin stable toolchain versions after verifying current Cloudflare Next.js support (OpenNext or officially supported alternative). Deploy a minimal SSR product route with dynamic metadata, API fetch, image behavior and preview authentication. Benchmark Worker CPU, memory, size and request usage; exercise cold start. Do not assume a full Next.js runtime fits Free. If incompatible, choose an approved lightweight SSR/hybrid framework or pre-rendered storefront plus explicit cache/rebuild policy; preserve SEO and separate deployments, document ADR, and ask before changing stack or spending. Static-only build must handle admin product edits without silent staleness; do not use pure SSG for indefinitely-changing catalogue unless a tested revalidation/rebuild mechanism exists.

### 2.3 Architectural invariants

1. One relational database and one authoritative pricing/inventory service. Frontend never decides final payable amount.
2. DB transactions cover related rows, not network calls. External side effects use durable event/job records with retry/reconciliation; there is no distributed transaction.
3. An order represents a business sale, payment attempts and shipments represent separate lifecycles. Persist snapshots and provider references.
4. Public catalogue may be cached. Prices, stock, discounts, shipping eligibility and quotes are validated afresh before checkout. Private customer/admin/payment data are never shared-cacheable.
5. All adapters normalize provider results and support mock, test, live environments explicitly. Capability gaps must become visible configuration or fallback/launch blockers.
6. All timestamps persisted in UTC as timestamptz, displayed in business timezone (proposed Asia/Kolkata).

## 3. Frontend and product experience

### 3.1 Site map and page contracts

| Route | Content and behavior |
|---|---|
| / | Brand hero and intro, collection discovery, featured products, story, gifting/contact, footer |
| /shop | Paginated/filterable catalogue; sort, search, empty/loading/error states, URL filters |
| /collections/[slug] | Published collection and its products |
| /products/[slug] | Image gallery, product/variant choices, price, availability, ingredient/allergen/storage/shelf-life information, delivery eligibility, add-to-bag |
| /cart | Local cart, quantity edits, line price/availability refresh; continue shopping |
| /checkout | Contact/address, live quote options, optional code, totals, consent/policies, hosted checkout; pending/error/retry states |
| /order/[publicRef] | Owned or guest-token-protected confirmation and tracking; private no-store and noindex |
| /track | Secure entry/recovery flow, no access by sequential public order number alone |
| /our-story, /contact | Approved content, contact information, optionally protected contact form |
| /shipping, /returns, /privacy, /terms | Owner-approved policies; no invented legal text |
| /account/* | v1.1 account, address and order history pages |
| /not-found | Branded 404; unpublished/archived product must not appear |

Admin routes: /login, /dashboard, /products, /products/new, /products/:id, /categories, /collections, /inventory, /orders, /orders/:id, /shipments, /payments, /discounts (as enabled), /content, /settings, /staff, /reports, /audit. Include role-aware navigation but never rely on it for authorization. CMS provides preview, validation, drafts and explicit publish. Archive instead of destructive deletion.

### 3.2 Brand design specification

Original user-supplied reference: image.png (original brand artwork, not a generated mockup). Use the exact accented logotype **MÉLOURA** and tagline “Somewhere between craving and poetry”. It has a warm parchment field, a dark brown vintage engraved open cacao pod with visible beans and leaves, fine-line cacao branches/flowers/pods in the corners, a wide refined serif wordmark and an italic editorial tagline. Preserve the proportions and character; do not replace it with a generic chocolate icon or alter brand spelling. Request original vector/transparent assets and separate engravings before production; if only raster is available, use it faithfully rather than pretending that a simplified trace is exact.

Proposed palette (not exact brand extraction): deep cacao #352219, chocolate #56382B, roasted cocoa #89634B, antique gold #B69A70, parchment #E8DECB, vanilla ivory #FAF6ED. High-contrast text/functional states must meet accessibility. Use Cormorant Garamond or other owner-approved licensed expressive serif and DM Sans/Manrope for utility. Self-host licensed font files, limit weights, use fallbacks. Premium editorial layouts: whitespace, warm paper, realistic approved chocolate photographs, delicate botanical frames; alternate occasional cinematic dark sections with cream, romantic gifting accents. No gratuitous badges, tiny text, generic stock art, or fabricated luxury claims.

Design references available separately: “Méloura Artisanal Chocolate Website Mockup.png” and “MÉLOURA Artisan Chocolate Shop.png” are exploratory mockups, not pixel-perfect specs. Build original UI using the supplied brand. The owner approves final visual direction. Admin should be practical, dense enough for operations, use related palette and good legibility, not cinematic animation.

**Motion spec:** opening 0.8–1.8 s progressive line reveal of original botanical elements with wordmark/hero fade; run once per session, never block shopping or delay LCP, show usable navigation immediately. SVG strokes only for approved vector artwork; use CSS opacity/transform for raster assets. Gentle reveal on scroll, 150–250 ms hover, card image zoom (~1.03), animated underline, smooth bag drawer and accessible quantity feedback. Avoid scroll hijacking, heavy video, infinite mandatory animations or layout shifts. Reduced-motion mode disables parallax, motion intro and nonessential animations; keyboard controls and stable focus work throughout. No autoplay audio.

### 3.3 UI state and interaction rules

- Cart is client convenience state in localStorage using versioned shape {variantId,quantity}; no PII, token, authoritative price or stock in it. On cart/checkout call validation; show price changes/unavailable items and obtain acknowledgement. Guests must be able to shop without sign-up.
- Server data is fetched via typed API client. Admin mutations invalidate query keys and public cache after commit; stale previews visibly revalidate.
- Product details and published CMS render with metadata, alt text, product/offer JSON-LD from verified current facts, robots/sitemap; no draft product leaks.
- All forms support keyboard, inline errors and submission loading. Disable repeated submit client-side and server-side idempotency. Do not silently lose paid state when refreshing/browser closes.
- Do not show instant delivery promises until address, product preparation and capacity/provider quote are known. Show unavailable reasons and other eligible methods.
- Every admin action has clear result and destructive confirmation where appropriate; refund, dispatch, archive and stock adjustment require reason/confirmation. Dashboard values are real aggregates, not decorative numbers.

## 4. Backend low-level design

Each module uses route/controller → schema/auth middleware → service → repository/RPC → database. Integrations live behind ports/adapters; not in controllers. Use shared Zod request/response schemas, database-generated types, explicit domain errors and structured logging with redaction.

| Module | Responsibility and boundaries |
|---|---|
| Identity | Resolve validated token, current staff roles, customer ownership, guest capability; no passwords stored by app |
| Catalogue | Published search/list/detail; admin product/variant/category/collection lifecycle, images |
| Inventory | Stock, reservations, production capacity, movements, expiry, atomic allocation |
| Pricing | Price + approved tax rules, discount limits, rounding, shipping totals; pure calculation + DB validation |
| Orders | Checkout idempotency, immutable snapshots, transitions, fulfilment and history |
| Payments | Provider order creation, verification, capture reconciliation, refund policy and attempt ledger |
| Shipping | Quote eligibility, provider selection, shipment commands, tracking normalization and manual fallback |
| Content | Validate and publish typed fixed-template sections, cache invalidation |
| Notifications | Transactional templates, outbox job dispatch/retry, message dedupe |
| Reporting | Read-only aggregation with date filters, clear definitions, CSV export with access controls |
| System | Durable webhook inbox, outbox, audit, scheduled jobs, health, observability |

## 5. Data model and database schema

### 5.1 Notation and conventions

Use PostgreSQL migrations under supabase/migrations; use generated UUID primary keys (gen_random_uuid()) unless identified otherwise, timestamptz created_at/updated_at, bigint paise for money (all >=0), integer positive quantities, text with check constraints or enum for limited statuses, case-normalized unique slugs/SKUs as appropriate, foreign keys and explicit delete policies. Money: integer paise only, currency INR for v1, no floating-point tax calculations. Use integer basis points or precise numeric for tax/discount calculations; document rounding and validate invoice policy. API money values must be safe integers, capped to a documented maximum. Business rules must exist in SQL constraints/RPCs where concurrency matters, plus Zod. Keep admin-only and PII tables under restrictive policies; service-role bypasses RLS and must never be exposed.

ER overview (arrows denote containment/relationships; many-to-many junctions explicit):

```text
profiles 1 ---- N addresses
profiles 0..1 - N orders (guest: nullable profile_id)
categories 1 -- N products 1 -- N variants 1 -- 1 inventory
products 1 ---- N product_images
products N ---- N collections via collection_products
variants 1 ---- N inventory_movements
orders 1 ------ N order_items N ---- 1 variants
orders 1 ------ N stock_reservations N -- 1 variants
orders 1 ------ N payment_orders 1 ---- N payments 1 -- N refunds
orders 1 ------ N shipments 1 ---- N shipment_events
orders 1 ------ N order_status_history
orders 1 ------ N order_access_tokens
orders 1 ------ N notification_outbox
coupons 1 ----- N coupon_redemptions N -- 1 orders
```

### 5.2 Core catalogue, identity & inventory tables

The following is an implementable logical schema, not a completed migration. All fields in each row are required unless explicitly nullable (?), optional/default specified, or phase noted. Common timestamps/IDs as above.

| Table | Fields, constraints and relationships |
|---|---|
| profiles | id uuid PK referencing auth.users(id), name text?, email text?, phone text?, status; no role in client-writable profile data |
| staff_members | user_id PK → auth.users, role owner/manager/fulfilment, active bool, refund_allowed bool default false, finance_allowed bool default false, invited_by?, last_changed_at; only authorized owner mutation |
| addresses (P1) | id, profile_id FK, recipient, phone, line1, line2?, city, state, postal_code, country default IN, is_default; owner-scoped |
| categories | id, name, slug unique, description?, sort_order, published bool |
| collections | id, title, slug unique, description?, hero_image_key?, published bool, sort_order |
| collection_products | collection_id FK, product_id FK, sort_order; composite PK |
| products | id, category_id FK?, name, slug unique, description, ingredients text[], allergens text[], shelf_life_days?, storage_instructions?, dietary/nutrition facts jsonb?, status draft/published/archived, local_enabled, national_enabled, featured, seo_title?, seo_description? |
| product_variants | id, product_id FK, sku unique, name, flavour?, piece_count?, net_weight_g?, price_paise, compare_at_paise?, active, fulfilment_type ready_stock/made_to_order, prep_minutes, packaged_weight_g, length_mm, width_mm, height_mm, tax_class?; active variants must have valid shipping data |
| product_images | id, product_id FK, variant_id FK?, storage_key unique, alt_text, sort_order, width?, height?, published bool; validate variant belongs to product |
| inventory | variant_id PK/FK, on_hand int, reserved int, version bigint; CHECK 0 ≤ reserved ≤ on_hand; ready-stock only; available = on_hand - reserved |
| production_capacity | id, variant_id FK, business_date, unit_capacity int, reserved int, committed int; UNIQUE(variant_id,business_date); check reserved+committed≤capacity; only made-to-order where owner opted in |
| inventory_movements | id, variant_id FK, order_id?, delta_on_hand, delta_reserved, reason, actor_id?, event_key unique; append-only audit of ready stock |
| stock_reservations | id, order_id FK, variant_id FK, qty>0, capacity_id FK?, expires_at, status active/committed/released/expired; UNIQUE(order_id,variant_id); track ready stock or production bucket, not both |

Use variant-level inventory rather than product-level. Ready-stock allocation is based on units; made-to-order items require configured capacity for a date/time or must be disabled for automatic checkout until capacity rules approved. Don't represent unlimited stock. For made-to-order production, reserved→committed moves capacity only; ready-stock decrements physical inventory on confirmation. Mixed carts use the most restrictive shipping eligibility and latest readiness; v1 does not split shipments.

### 5.3 Commerce and integrations

| Table | Fields, constraints and relationships |
|---|---|
| shipping_quotes | id, identity_scope_hash, cart_hash, address_hash, method local_instant/local_scheduled/national_standard/national_express (only supported), provider, provider_quote_ref?, currency, fee_paise, eta_min/max or estimated_date?, expires_at, rules_version, details jsonb (non-secret) |
| orders | id, public_ref unique random/display reference, profile_id FK?, contact_email, contact_phone, recipient/address_snapshot jsonb, status, currency, subtotal_paise, discount_paise, tax_paise, shipping_paise, total_paise, quote_id FK?, delivery_method, selected_provider, promised_ready_at?, reserved_until?, policy_version, idempotency_key, idempotency_scope, request_hash, version, created_at, confirmed_at?; UNIQUE(scope,key); snapshot encrypted/restricted as applicable |
| order_items | id, order_id FK, variant_id FK, sku_snapshot, product_name_snapshot, variant_name_snapshot, quantity, unit_price_paise, line_subtotal_paise, line_discount_paise, line_tax_paise, line_total_paise, product facts snapshot relevant to sale, packaged dimensions snapshot |
| order_status_history | id, order_id FK, from_status?, to_status, reason, actor_id?, event_key unique, created_at |
| order_access_tokens | id, order_id FK, token_hash unique, expires_at, revoked_at?, last_used_at?; never store plaintext; optional usage audit |
| payment_orders | id, order_id FK, provider, provider_order_id? unique by provider, amount_paise, currency, status creating/created/unknown/closed, operation_key unique, created_at |
| payments | id, order_id FK, payment_order_id FK, provider, provider_payment_id unique by provider, amount_paise, currency, status authorized/captured/failed/reversed, captured_at?, provider_error_code? |
| refunds | id, payment_id FK, order_id FK, amount_paise>0, reason, initiated_by, provider_refund_id? unique by provider, operation_key unique, status pending/processing/succeeded/failed/unknown |
| shipments | id, order_id FK, provider, method, provider_shipment_id?, provider_order_ref?, awb?, tracking_url?, courier_name?, shipping_fee_snapshot_paise, actual_fee_paise?, status, operation_key unique, booked_at?, delivery_eta?, delivered_at?, failure_reason? |
| shipment_events | id, shipment_id FK, provider_event_key unique by provider/shipment, observed_at, received_at, raw_status, normalized_status, public_description?; raw payload minimal/redacted |
| delivery_zones | id, name, type local/national, active, rules jsonb (pickup coordinates or postal-code rules; validate schema), priority, max_radius_km?, max_transit_days?, operating_hours?, cutoff?, pricing_policy |
| coupons | id, code unique uppercase, type percent/fixed, value (bps or paise), starts_at, ends_at, minimum_subtotal_paise, max_discount_paise?, total_limit?, per_customer_limit?, active, eligible rules JSON |
| coupon_redemptions | id, coupon_id FK, order_id FK unique per coupon/order, identity_hash?, discount_paise, state reserved/used/released; enforce limits atomically; guest limits are policy-dependent |
| webhook_events | id, provider, external_event_key, payload_hash, minimal encrypted/restricted payload or necessary fields, received_at, state received/processing/processed/retry/dead, attempts, next_attempt_at?, last_error?; UNIQUE(provider,external_event_key) |
| notification_outbox | id, order_id FK?, event_type, channel, recipient, template_key, template_data (minimal), dedupe_key unique, status pending/sending/sent/retry/dead, attempts, next_attempt_at, leased_until?, provider_message_id? |
| integration_jobs | id, kind, entity_id, operation_key unique, status pending/running/succeeded/retry/unknown/dead, attempts, next_attempt_at, leased_until?, error_code?, payload minimal; durable provider work |
| audit_logs | id, actor_id?, actor_type, action, entity_type, entity_id?, reason?, before/after redacted jsonb?, request_id, created_at; append-only, no raw secrets/addresses/payment details |

### 5.4 CMS and settings

| Table | Fields |
|---|---|
| homepage_sections | id, type enum hero/featured_collection/featured_products/story/announcement/gifting, sort_order, enabled, draft_payload jsonb, published_payload jsonb?, published_at?, version; payload schema validated by type |
| banners | id, title, subtitle?, image_key?, alt_text?, target_path?, starts_at?, ends_at?, enabled, position |
| site_settings | key PK, value jsonb, version, updated_by; whitelist and validate per key; separate sensitive config in secrets, not CMS |
| policy_documents | id, type privacy/terms/shipping/returns, version, content sanitized text/markdown, published_at?, active; immutable published revisions |

Required settings: business contact & legal details, currency, timezone, pickup location, operating hours, instant radius/cutoff, local/national toggles, holidays, max transit, packaging rules, shipping fee policy, minimum order if applicable, tax mode (approved), order reservation TTL, email sender, dispatch approval flag. Secrets and credentials never editable via generic settings endpoints.

### 5.5 Indexes, RLS and transactional RPCs

Indexes: active product slug, category/status, collections joint, variant SKU/product, inventory variant, reservations(order_id,status) and (status,expires_at), order(profile_id,created_at), order(status,created_at), public_ref, provider IDs, shipments(order_id,status), webhook/job/outbox(status,next_attempt_at), audit(created_at,entity_type/entity_id). Search initially case-insensitive indexed slug/name or Postgres full-text; avoid paid search infra. Add query indexes from measured plans. Keep immutable orders after archive; FK restrict product/variant deletion.

Enable RLS on every exposed table. anon has read-only access to explicitly published public catalogue/content views or route API (prefer API only). authenticated user reads its own profile/addresses/orders via validated ownership; no direct writes to orders, payments, inventory, staff or CMS. Admin API first verifies trusted user identity and current active staff permission; privileged service role used only in handlers/repositories requiring it. Restrict RPC execution to intended roles, revoke public execute and set safe search_path for SECURITY DEFINER functions. Avoid privileged views that unintentionally bypass RLS. Audit compound access and tests for cross-user leaks.

RPC design (names internal and stable, parameters validated):
- reserve_checkout: lock eligible inventory rows in deterministic variant-ID order; create order+items+reservations+coupon holds in same transaction; check idempotency scope/key & request hash, all active product/variant facts, quote binding/expiry, available units/capacity and approved pricing version; roll back entire transaction on shortage.
- commit_paid_order: lock order and related payment/reservation rows, verify captured provider payment matches expected amount/currency/order identity, check payment not already consumed; commit reservations/coupon holds and order transition atomically; create unique history and outbox events. If expired, try reallocation only per approved rules; else exception/reconciliation refund workflow.
- release_expired_reservations: batch lock pending orders/reservations; coordinate with payment reconciliation, release only active holds once, persist history. Avoid holding DB transaction while talking to provider.
- adjust_inventory: authorized reasoned delta, refuses negative or reducing below active holds, unique mutation key, append inventory movement.
- create_refund_request / apply_refund_event: lock payment/order, ensure requested plus pending/succeeded refunds ≤ captured amount, write job and update derived state; no stock restock until actual return inspection if shipped.
- claim_job_batch: transactional leases using SKIP LOCKED where appropriate, bounded batches, retry backoff, recover expired leases. Finalize job only after provider response persisted.

## 6. REST API contract

API base /v1. Use JSON camelCase payloads, UTC RFC3339 timestamps, opaque UUID ids, integer paise. Error envelope shape:

```json
{"error":{"code":"OUT_OF_STOCK","message":"An item is no longer available.","details":{"variantId":"<uuid>"},"requestId":"<opaque>","retryable":false}}
```

Success shape {data, meta?}; list meta includes nextCursor and limit. Limit default 20/max 100, opaque cursor with deterministic sort; avoid unbounded exports. Common status: 400 malformed, 401 unauthenticated, 403 unauthorized, 404 unavailable/private not found, 409 conflict/idempotency mismatch/stock, 422 validation or product ineligible, 429 rate limit, 502/503 provider unavailable, 500 unexpected. No stack traces or sensitive error payloads. CORS explicit allowed origins; no wildcard credentialed requests.

### 6.1 Public/customer endpoints

| Method / path | Contract / auth |
|---|---|
| GET /health | Public shallow status/version, no secrets or dependency internals; private readiness if needed |
| GET /products | Public published list, q/category/collection/sort/cursor/limit; no private stock counts |
| GET /products/:slug | Public published details/variants/current displayed prices, eligibility flags, images |
| GET /categories, /collections | Published records, sort and filters |
| GET /collections/:slug | Published collection; pagination for product list |
| GET /content/homepage | Published validated payload only, version and cache headers |
| GET /policies/:type | Active policy version |
| POST /cart/validate | Public rate-limited items[{variantId,quantity}], coupon? → lines, totals excluding unquoted delivery, errors, version/cart hash |
| POST /shipping/quotes | Public rate-limited items, address/postalCode, coupon? → eligible quote options, expiration, reasons; use exact address where Quick requires |
| POST /checkout | Guest session or customer JWT, Idempotency-Key header; contact/address/items/quoteId/coupon?/policyVersion; creates order and payment intent |
| POST /orders/:id/payment-session | Authorized own order (guest proof or JWT), idempotent create/recover same provider order; reject if expired/cancelled/paid |
| POST /payments/verify | Authorized own order; store callback ids/signature; server verifies and reconciles; returns processing/confirmed, not trust client success |
| GET /orders/:ref | Guest capability or owned customer JWT, no-store; safe order details |
| GET /orders/:ref/tracking | Same auth; carrier tracking and normalized history |
| POST /orders/access/recover | Rate-limited guest reference/contact; generic response, send secure link only to verified order contact |
| GET/PATCH /me, GET/POST /me/addresses | P1 authorized customer only; own data |
| GET /me/orders | P1 authenticated own orders |

### 6.2 Protected admin endpoints

Every /admin route requires valid token, active staff membership, MFA assurance and permission. Actions accept Idempotency-Key for non-idempotent side effects; use version or If-Match where concurrent editing might overwrite data.

| Method / path | Permission / contract |
|---|---|
| GET /admin/dashboard | permitted aggregates: paid revenue, orders, pending dispatch, low-stock; timezone/date bounds |
| GET/POST /admin/products | owner/manager catalogue view/create; drafts default |
| GET/PATCH /admin/products/:id | authorized view/update, expected version; publish/unpublish explicit |
| POST /admin/products/:id/publish, /archive | validate required facts/images, variants/stock; audit |
| POST/PATCH /admin/products/:id/variants | create/edit variant; SKU uniqueness and package validation |
| GET/POST/PATCH /admin/categories, /collections | owner/manager; archive/disable and validate relationships |
| POST /admin/images/upload-ticket | owner/manager; short-lived constrained upload URL; confirm asset server-side before publish |
| GET /admin/inventory | staff permitted read; includes stock, reserved, available/capacity |
| POST /admin/inventory/adjust | owner/manager; variantId, delta, reason, idempotency key |
| GET /admin/orders, /admin/orders/:id | staff scoped fields; filter, search, pagination |
| POST /admin/orders/:id/transition | allowed domain transition, expectedStatus, reason; reject arbitrary patch |
| POST /admin/orders/:id/ship | owner/manager/fulfilment; packed and payment verified, approved service + package; durable job, no duplicate booking |
| POST /admin/shipments/:id/cancel | allowed by provider capability; reason; reconcile asynchronously |
| GET /admin/payments, /admin/refunds | finance permission; no payment instruments |
| POST /admin/orders/:id/refund | owner or explicitly permitted manager; amount, reason, paymentId; idempotent |
| GET/PATCH /admin/content/:sectionId | owner/manager; draft payload with version |
| POST /admin/content/:sectionId/publish | publish validated payload and invalidate cache |
| GET/PATCH /admin/settings | owner only for critical rules; validated keys, audit |
| GET/POST/PATCH /admin/staff | owner only, invite/disable/grant through privileged service, never public signup |
| GET /admin/reports/sales | finance permitted date-range metrics/export, CSV injection protection |
| GET /admin/audit | owner read-only and paginated; redacted fields |

### 6.3 Example checkout request / response

```json
{
  "items":[{"variantId":"<uuid>","quantity":2}],
  "contact":{"name":"Example Customer","email":"customer@example.test","phone":"+91XXXXXXXXXX"},
  "address":{"line1":"Example address","line2":"","city":"Example city","state":"Example state","postalCode":"123456","country":"IN"},
  "quoteId":"<uuid>",
  "couponCode":null,
  "policyVersion":"v1"
}
```

Header: Idempotency-Key: <client-generated UUID>. Server scopes key to guest session or authenticated identity, hashes canonical request; same key+payload returns same order/result, different payload gets 409. The guest session is a short-lived signed or random session credential, not an arbitrary client identity.

```json
{
  "data":{
    "orderId":"<uuid>","publicRef":"MEL-<random>",
    "orderStatus":"pending_payment","currency":"INR",
    "subtotalPaise":99800,"discountPaise":0,
    "taxPaise":0,"shippingPaise":7900,"totalPaise":107700,
    "reservationExpiresAt":"2026-12-24T12:15:00Z",
    "payment":{"state":"created","provider":"razorpay","keyId":"<public-test-key>","providerOrderId":"<provider-order>","amountPaise":107700}
  }
}
```

Numbers and zero tax are illustrative test fixtures, not real tax policy. A provider timeout returns an explicit payment session state (creating/unknown) and retry/recover path tied to same order; do not create another checkout silently. Guest order access should be transferred through secure session/capability; never place tokens in analytics or public logs.

### 6.4 Webhook routes

POST /v1/webhooks/razorpay, /v1/webhooks/shiprocket/quick, /v1/webhooks/shiprocket/domestic; optional /v1/webhooks/resend if capability available. Only mount integrations with implemented and verified auth. Read exact raw body before parse for signature protocols; enforce body limits, provider auth, event identifiers, timestamp/replay rules where supported. Deduplicate durable inbox using provider event ID, else documented stable event identity; hash body for integrity. Acknowledge quickly once persisted; process via bounded scheduled worker. If no reliable authentication for carrier event, treat as hint, poll authenticated API for authoritative status before updating. Don't trust caller IP or a guessable webhook URL as sole protection. Reconcile events which arrive out of order; do not regress terminal status or fulfil twice.

## 7. Core workflows and consistency rules

### 7.1 Admin changes → storefront

Admin obtains JWT + MFA → PATCH draft with current version → API validates permission and schema → transactional update and audit → explicit publish → mark public cache keys stale/invalidate → storefront queries published DTO → UI renders new data. For changes to published prices and availability, checkout always reads authoritative DB. A concurrent edit conflict gets 409, not silent last-write-wins. Archive products and variants without changing old order snapshots. Image uploads use controlled bucket/path, allowed MIME, size limit, dimensions and content validation (reject SVG uploads by non-developers unless sanitized), and asset confirmation before publication.

### 7.2 Checkout price computation and reservation

1. Validate cart: active variant IDs, quantity bounds, eligibility, current price, applicable discounts/tax rules, per-order policy. Return updated item display, total excluding unquoted shipping, and cart version. Client shows changes for confirmation.
2. Validate address and request quotes; route eligible methods (see §9). Store short-lived quote bound to canonical normalized address, quantities and relevant rules/price version. Never trust quoted fees sent from the client.
3. On checkout, validate quote ownership/binding/expiry, inventory and rules again. Requote and request explicit acknowledgement if price, method or amount changed. No external call while holding the DB lock.
4. Transactionally create pending order, item snapshots, active inventory/capacity reservations, coupon hold, payment-intent placeholder, idempotency receipt. Proposed reservation TTL 15 minutes, configurable after merchant tests, not a guaranteed provider session duration.
5. Create/recover provider order outside transaction using persisted operation key and merchant reference, then persist provider ID. If request outcome ambiguous, mark unknown and reconcile instead of unconditionally retrying payment creation. Only expose checkout session for the stored matching provider order.
6. Customer pays on hosted interface. Callback sends IDs/signature to backend; backend independently verifies capture, amounts and linkage. Webhook or reconciliation independently confirms if browser closes.
7. Commit paid order transaction; convert active holds into sold units/committed capacity, mark payment captured, order confirmed, record status history, enqueue unique confirmation notifications. Notify and render order tracking.
8. Admin prepares and packs; dispatch explicit authorized action after confirmed payment, creates durable shipment job. Update shipment only when provider confirms; keep manual exception queues visible.
9. Guest tracking or customer account retrieves safe normalized order/shipment status, not raw provider information. Delivery completes order.

Order total formula: subtotal = sum(unit_price_paise × qty); discount = sum assigned line discounts; tax = approved tax method across taxable items and relevant shipping; total = subtotal − discount + tax additions + shipping. When listed prices are tax-inclusive, tax reporting is extracted, not added again; snapshot explicit tax mode. Allocate rounding differences deterministically and sum exactly. State legal/invoice configuration unresolved until owner/accountant confirms. Coupon redemptions include reserved and used limits; release only on terminal expiry/cancel. Refuse quoting with missing tax/price configuration in production.

### 7.3 Atomic inventory and expiry

For all cart variants, use ordered row locks or conditional UPDATE with on_hand-reserved >= requested_qty; check affected rows. Verify all succeed in one transaction. For production buckets, lock capacity and ensure capacity-reserved-committed >= requested qty. Any failure causes full rollback and exact stock error. DB uniqueness means replayed checkout cannot create another reservation. Use integer movements and invariant checks. On capture with active reservation: decrement ready-stock on_hand and reserved by qty, or move capacity reserved→committed. On expiry/cancel: decrement reserved only; on order refund never automatically return shipped stock. Scheduled expiration job checks for unresolved or recently authorized payment, reconciles before releasing where necessary, then expires atomically. Late captures require reallocation if all stock and eligibility remain valid under explicit policy; otherwise order status exception, staff alert and documented refund. Never substitute unavailable products or charge extra without customer consent.

### 7.4 State machines

Transitions are server commands, not arbitrary updates. Order:
- pending_payment → confirmed (captured match + inventory committed), expired/cancelled (no capture and holds released), exception (ambiguous payment or late capture).
- confirmed → preparing → packed → dispatched → delivered; confirmed/preparing/packed → cancelled only per approved policy and after appropriate refund/stock handling. dispatched → delivery_failed/returned by authenticated carrier events or verified manual resolution.
- exception → confirmed only by successful reconciliation and allocation; exception → cancelled after appropriate financial resolution.
- Payment/order/shipment events maintain separate ledgers. Transactional transition guards check current status/version. Terminal or out-of-order events must not regress state; manual corrections append audit trail with reason.

Payment attempts: created provider order → individual payment attempts authorized/failed → captured or reversed; multiple failed attempts can coexist with one captured payment. Only one captured amount may fulfil an order; duplicate/unexpected captures go to exceptions and refund review. Refund ledger pending → processing → succeeded/failed/unknown; derived aggregate is unpaid, captured, partially_refunded, refunded, or exception. Do not treat authorization alone as payment confirmation.

Shipment: not_booked → booking_pending → booked → picked_up → in_transit → delivered; branches booking_unknown, failed, cancelled, delivery_failed, return_initiated, returned. Retry only if safe. V1 one active shipment per order; keep failed/cancelled history. Unique partial constraint or command lock prevents concurrent active bookings. Order may remain packed while shipment booking is unresolved.

## 8. Payment provider design (Razorpay)

Use Razorpay hosted checkout and documented Orders, Payments, Refunds and Webhooks APIs via server adapter. Interface internal:
- createPaymentOrder({internalOrderId,amountPaise,currency,merchantRef,operationKey})
- fetchPayment({providerPaymentId}) / fetchPaymentOrder
- verifyCheckoutSignature({storedProviderOrderId,paymentId,signature})
- createRefund({paymentId,amountPaise,reason,operationKey}) and fetchRefund
- verifyWebhook(rawBytes,headers); normalize verified event.

Test mode first, no live credentials in previews. Public key ID may reach client; secret, webhook secret and privileged token server-only. Read server-stored provider order ID, calculate documented checkout HMAC SHA-256 over stored order ID plus payment ID and compare safely; never trust order ID only from callback. Webhook signature verified against raw bytes with webhook secret via current provider method. Verify captured status, amount, INR and internal↔provider linkage via verified event or authenticated provider fetch. Process both callback and webhook through same transactional commit path with unique provider payment identifier. Payment completion cannot be asserted using a screenshot, redirected URL, browser success flag or frontend DB write.

Persist intent and merchant reference before external create. Use provider-supported idempotency where available; do not assume it exists for every API. Unknown results require querying/reconciling provider records or manual review before another create. Handle payment failure, pending/authorized capture, duplicate/order mismatch, refund and chargeback/dispute handling; staff receive visible exception alerts. Actual refund only authorized owner/permitted manager, check available captured amount including pending refunds, store refund operation and reconcile until provider confirms. Refunds need no card data. Separate live/test ledgers. Payment live gate: merchant KYC, bank/settlement, allowed methods, current fee quote and website/policy acceptance, capture mode, signature tests, duplicate/late events, test refund, reconciliation and owner-approved real transaction.

Official integration reference: [Razorpay payment integration](https://razorpay.com/docs/payments/payment-gateway/quick-integration/integration-steps). Recheck [Razorpay docs](https://razorpay.com/docs/) and [pricing](https://razorpay.com/pricing/) before enabling live.

## 9. Delivery provider design

Two delivery modes: hyperlocal on-demand delivery (proposed Shiprocket Quick) and domestic courier shipping (proposed Shiprocket Domestic). “Instant” means eligible local delivery estimate after preparation, serviceability and actual rider availability, not guaranteed minutes; “national” means eligible interstate shipping to serviced pincodes, not universal coverage. Actual origin city, service areas, temperature-sensitive item eligibility and pricing unknown.

### 9.1 Routing and quoting

Input: canonical address + PIN, pickup location, cart items with packaged weight/dimensions, preparation/capacity, current local time, shipping policy and product flags. Local requires every item locally eligible, radius/zone/serviceability, operating hours, ready or approved achievable prep time and provider availability. Scheduled local option is P1 unless provider/owner approved. Domestic requires every item nationally eligible, destination serviced, packaging and shelf life suitable for quoted ETA, season/restriction checks, transit time bound. Same city may offer both if eligible. Return ALL eligible options, not a fixed local/national toggle. For mixed local-only and national items outside local zone, reject with explanation; customer may edit cart. No cold-chain guarantee; verify courier acceptance and operational packaging with business.

Calculate shipment parcel based on approved packing algorithm, not by blindly summing product dimensions; use package fixture presets, volumetric weight/provider rules as documented. Quote returns method, normalized carrier, feePaise, optional ETA range, expiresAt, customer-facing disclaimers and opaque quoteId. If exact quote unavailable, either disable method or use explicitly approved fixed-fee/manual delivery policy with verified serviceability. Never advertise sample prices as live. Revalidate before payment; after payment honor accepted customer price and record actual carrier cost separately (unless customer explicitly agrees to changed arrangements). Never add an undisclosed post-payment charge.

### 9.2 Adapter contract (internal)

```typescript
interface ShippingProvider {
  capabilities(): ShippingCapabilities;
  quote(input: ShippingQuoteInput): Promise<ShippingQuote[]>;
  createShipment(input: ShipmentInput): Promise<ShipmentResult>;
  getShipment(providerId: string): Promise<ShipmentStatus>;
  cancelShipment?(providerId: string): Promise<CancelResult>;
  verifyWebhook?(raw: Uint8Array, headers: Headers): Promise<VerifiedEvent>;
}
```

Implement MockShippingProvider (deterministic fixtures, errors and events) plus QuickAdapter and DomesticAdapter only once documents/merchant sandbox/access are verified. Inputs include operation key, order reference, contact/address, pickup, item summary, package weight/dimensions, payment mode prepaid, requested quote/service. Outputs include provider identifiers, carrier/AWB if applicable, actual fee, tracking URL if provided, normalized status, error categories. Quick may not use AWB/label; Domestic may require order/create, courier assignment, label/AWB and pickup steps. Do not hardcode that either provider exposes every operation. Persist each completed operation independently and only advance based on verified results. No rider booking until operator marks packed and approves. If failure, retain paid packed order, alert staff, offer documented manual dispatch or retry after reconciliation. For unknown timeout, query provider or review dashboard by merchant reference before booking again. For cancellation, require confirmed provider state and separate refund policy.

### 9.3 Admin shipping settings and launch gates

Owner controls pickup location, local service radius/allowlist, hours/cutoff, lead time, local/national toggles, holiday closures, per-variant ready/made-to-order and product shipping eligibility, package profiles, delivery pricing/threshold, restricted pincodes/routes, manual fallback. Default unavailable until configured. Fulfilment staff can mark preparing/packed, book approved shipment, print available label and view tracking. Sensitive address data limited to fulfilment roles and provider minimum.

**Open provider checks:** account-specific Quick city coverage, rider timings, quotes, GPS/address requirements, test flow, auth/credentials, API access or subscription/minimum volume, pricing incl taxes/surcharges, allowed chocolate/food products, domestic pincode coverage, transit limits, tracking webhooks/authentication, cancellation/refund rules, non-delivery/return policy. Verify both products separately; one Shiprocket account or API credential must not be assumed. If Quick API is not available without upgrade, keep adapter disabled and support a manual local-delivery workflow with owner-approved fee/serviceability; compare alternate providers only with approval. Do not enable either service in production merely because a mock works.

Reference starting points (provider details still require verification): [Shiprocket](https://www.shiprocket.in/), [Shiprocket Quick](https://quick.shiprocket.in/), [Shiprocket API documentation](https://apidocs.shiprocket.in/).

## 10. Security, privacy and operational safeguards

- Authentication: Supabase Auth issues customer/staff tokens. Hono verifies JWT issuer, audience, expiration and cryptographic signature using verified official approach; check current DB role/status rather than stale frontend claims. Require AAL2/MFA on admin routes and staff activation/invite; disabled accounts denied immediately for privileged operations. Rate-limit login/recovery; owner must create first admin through secure bootstrap script, not default password. Use least privilege, scoped invite channel and audit.
- Guest access: cryptographically random ≥128-bit token, stored only as hash, expiry and revocation; send only to approved contact. Prefer token exchange into short-lived HttpOnly Secure cookie scoped to API where deployment permits, or safely authorized bearer workflow; avoid query string in logs/referrers, no third-party tracking on order pages. Link fragment/token exchange and URL cleanup; generic recovery response; no order access by predictable reference or email alone. Customer auth owns only their order IDs.
- Secrets: server env only; anon/public key okay with correct RLS. Never set service-role/ship/payment secrets in NEXT_PUBLIC or VITE variables; no log/config endpoint or client bundle leak. Isolate environment credentials; rotate on suspected exposure.
- CORS allow approved actual origins only, handle preflight; for credentialed cookie calls use explicit origins, CSRF protections (same-site config, Origin/CSRF token). Bearer token flow avoids cookie CSRF but still requires XSS prevention. Secure headers: CSP with necessary Razorpay domains, frame controls except necessary provider integration, HSTS on production domain, Referrer-Policy and no-store where sensitive. Sanitize CMS/markdown, escaping, prepared queries, strict validation and size limits. No raw rich HTML unless sanitized.
- Rate-limit guest quote/checkout/recovery/search and webhook ingress by purpose, avoid relying solely on IP; Turnstile for abuse-prone flows. Limits configurable and verified for free tier; no expensive unrestricted loops. Enforce auth at every resource and command, not navigation alone.
- Data minimization: store only contact/address needed for orders/fulfilment; no card/CVV/UPI credentials. No PII in analytics, logs, crash reports or demo data. Define approved retention, export/deletion request handling and anonymization while retaining legally required order records. Limit CSV access, quote cells that could execute formulas. Backup encrypted and access-controlled.
- Owner and trusted legal/accounting advisors approve business identity, food-product labels, ingredients/allergens/nutrition, shelf life and packaging, applicable food licensing, consumer terms, privacy, cancellation/refund, taxes/invoice and shipping requirements before launch. This document does not determine legal obligations or tax rates. Avoid fabricated policies or reviews.

## 11. Caching, observability and recovery

### 11.1 Performance and resource controls

Cache only public published reads. Static versioned brand/fonts/images CDN long TTL, immutable; image sizes generated/optimized offline or at upload (WebP/AVIF, responsive sizes), lazy-load below fold. Catalogue and content short TTL (proposed 60–300 s) with cache version or targeted purge on publish; browser fetch revalidation and admin invalidation. Never cache private checkout/order/admin endpoints publicly, set Cache-Control private/no-store. Worker/CDN cache invalidation may be per-location; bounded staleness acceptable for display only; revalidate checkout on origin. Do not assume paid KV, image transformation or queue features available; use database outbox + bounded Cron Trigger and public cache where possible.

Free-tier planning references checked 24 December 2026: [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) lists Free 100,000 requests/day and 10 ms CPU/invocation; account/runtime limits also matter. [Supabase database free cost](https://supabase.com/kb/faqs/platform/database-only-cost) states 500 MB database and possible inactivity pause after one week; verify storage/egress/auth quotas, backups and project count on [pricing](https://supabase.com/pricing). [Resend pricing](https://resend.com/pricing) lists 3,000 emails/month, 100/day and three verified domains on Free; production sending domain verification required. The business should plan for paid domain registration/renewal if a professional custom hostname is desired and for actual payment and delivery charges. No provider quota or uptime guarantee; verify current terms, eligibility, cost and limits at go-live; do not auto-enable billing.

Illustrative capacity only: 3,000 monthly visitors × 25 dynamic requests + 100 orders × 20 extra = 77,000/month (~2,567/day average; peaks and CPU not modeled). 50 products × 4 images × 200 KB ≈40 MB originals/optimized images before variants. Four emails per 100 orders ≈400/month; daily/email retry caps still apply. Track usage, spending thresholds and upgrade alert options. Plan controlled migration before quota exhaustion; free Supabase pause and lack of automated recovery may justify paid database if store becomes operationally critical.

### 11.2 Deferred jobs, failures and alerting

Durable outbox/inbox and integration jobs are PostgreSQL tables; Cron Worker polls bounded batches, leases and processes outside DB transaction, redacts errors, exponential backoff with jitter, max attempts and dead state. Tune batch size to Worker CPU and request/subrequest constraints. Use unique operation/event keys and idempotent downstream operations. A crashed lease is reclaimed; unknown external side effects require provider query/manual review, not blind retry. Schedule inventory expiry and payment reconciliation (proposed every 5 minutes where supported), shipment polling when reliable webhooks absent, notification sends, daily backup/export outside worker if required. Provider errors produce actionable dashboard tasks.

| Failure | Required system behavior |
|---|---|
| Double checkout click / network retry | Same idempotency key returns original order; no duplicate holds |
| Two purchases last item | One succeeds transactionally; other gets 409; stock invariant |
| Checkout abandoned | Release eligible reservation after expiry/reconciliation |
| Payment succeeded browser closed | Signed webhook or polling confirms order; confirmation from DB |
| Duplicate/stale payment or delivery events | Deduplicate; no regression, duplicate order/shipment/email |
| Payment amount/currency mismatch | Exception, no fulfilment; reconcile |
| Late capture after release | Reallocate under policy or refund review; no oversell |
| Payment/shipment create timed out | Persist unknown; query/resolve before retry |
| Shipping provider offline / no rider | No fake quote; show unavailable or approved fallback; packed paid order exception |
| Notification fails | Retry outbox; paid order unaffected |
| DB unavailable or paused | Fail closed for writes; clear temporary message, no payment creation |
| Failed deployment | Roll back previous compatible app/API release; migration compatibility |
| Data deleted accidentally | Archive, audit; restore from tested backups |

Log structured JSON: requestId, route, latency, result status, sanitized error code, entity ID, provider/event key (non-sensitive). Track quote failures, checkout conversion, paid pending orders, reservation age, job retry backlog/dead, duplicate events, shipment exceptions, latency/error rate, quota usage. Alerts to owner/developer by approved free channel plus admin operational view, not just console. Dashboard “revenue” define captured money minus succeeded refunds excluding/including shipping explicitly; never count pending orders as paid. Track order count and refunds separately. Export timezone bounded, real data and permission-controlled.

Backups: versioned migration and schema in git, daily encrypted database export including required auth/customer relationships via supported procedure; encrypted assets export or independently reproducible original assets. No PII in git. Private storage with access restrictions; backup retention and recovery roles explicitly approved. Restore to non-production protected environment and validate checksums, referential integrity, order/payment totals and asset links. If free plan cannot meet agreed recovery objectives, report cost/reliability gap and get approval.

## 12. Admin permissions and CMS

| Action | Owner | Manager | Fulfilment |
|---|---|---|---|
| View catalogue and inventory | Yes | Yes | Yes |
| Create/edit/publish products, categories, collections | Yes | Yes | No |
| Change price, stock, promo, CMS | Yes | Yes | No |
| View/prepare/pack/dispatch orders | Yes | Yes | Yes (limited data) |
| Cancel order / financial refund | Yes | Only explicitly authorized | No |
| Sales report/finance data | Yes | Only explicitly authorized | No |
| Staff, provider settings, shipping/tax policies | Yes | No | No |
| Audit access | Yes | limited if approved | No |

Owner transfers daily business control to admin, never need code deploy for normal product/price/stock/image/content updates. Admin can edit validated hero text/image, featured references, collection ordering, announcements, story, banners, and section visibility/order where layout safely supports it. Developer owns brand typography, palette, layout components, SVG assets, animation code, breakpoints, accessibility and API schema. Keep approved fixed layouts, no unrestricted page builder. Publish only valid references to published catalogue; preview protected and isolated. Audit before/after redacted change, actor, requestId and timestamp. Content changes not privileged HTML/script.

## 13. Environment, configuration and deployments

| Environment | Setup | Safety |
|---|---|---|
| Local | pnpm dev, local Supabase CLI/dev DB, mock payment/shipping/email; seeded fixtures | No real data, no live credentials |
| Staging | Preview/storefront + admin + API, separate Supabase project or isolated local/test environment, Razorpay test, mock/approved shipping sandbox | Auth guard, noindex, unmistakable TEST label |
| Production | Separate production apps/DB, approved domains/keys/config, monitored | No mock integration, restricted credentials, deploy approval |

One proposed custom domain: meloura.in → storefront, www alias, admin.meloura.in → admin, api.meloura.in → API. Availability unverified; no need to buy now. Free provider subdomains for initial demo; confirm live merchant acceptance and production sending domain. Free certificates managed by host. Preview origins explicitly allowlisted. Separate app deployments; keep API v1 compatible during rolling frontend deploys.

Define .env.example (names only, never actual keys):
- Public storefront/admin: NEXT_PUBLIC_API_BASE_URL, VITE_API_BASE_URL, respective Supabase URL and publishable/anon key if client Auth needs them; public Razorpay key ID only via checkout response.
- API secrets/bindings: APP_ENV, API_BASE_URL, STOREFRONT_ORIGINS, ADMIN_ORIGINS, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (or scoped server role), SUPABASE_AUTH_CONFIG, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, SHIPROCKET_DOMESTIC_CREDENTIALS, SHIPROCKET_QUICK_CREDENTIALS, provider webhook auth where supported, RESEND_API_KEY, EMAIL_FROM, GUEST_TOKEN_SECRET, PAYMENT_MODE, SHIPPING_MODE, EMAIL_MODE. Use validated Worker secrets/config and documented real names. No secrets in frontends, repo or generic DB settings; production env validation fails if modes are mock.
- Business rules: versioned site_settings seeded with safe disabled defaults. Credentials provisioned only in business-owned accounts. Domain, Cloudflare, Supabase, Razorpay, Shiprocket and mail accounts should be business-owned with least-privilege developer access.

CI/CD: private GitHub repo with protected main, branch PR, lockfile and pinned Node/pnpm; lint/typecheck/unit tests, migration replay, integration tests, builds for all apps and smoke tests. Separate staging deployment from feature/approved branch; run end-to-end test; production manual approval with compatible migrations first (expand/contract), then API and apps. Roll back by known release ID; avoid destructive migrations until old version not needed; take backup before irreversible change. Document DNS, environment variables, key rotation, restore, emergency disable-checkout, provider status and contact procedures. GitHub/Cloudflare build allowances verified before launch.

## 14. Repository layout and developer commands

```text
meloura/
  apps/
    storefront/        # Next.js app router, features, components, motion
      src/app/
      src/features/
      src/components/
      public/brand/
    admin/             # React/Vite routes, layouts, operations
      src/pages/
      src/features/
      src/components/
    api/               # Hono Worker
      src/index.ts
      src/middleware/
      src/modules/{identity,catalogue,inventory,pricing,orders,
                   payments,shipping,content,notifications,reports}/
      src/integrations/{payment,shipping,email}/
      src/jobs/
      wrangler.jsonc
  packages/
    contracts/         # Zod DTOs, enums and shared types
    api-client/        # versioned typed REST calls
    database/          # generated DB types + server-only helpers
    design-tokens/     # brand tokens, not admin permission logic
    config/            # TS/lint config
  supabase/
    migrations/
    seed.sql           # fictional fixtures only
  tests/{integration,e2e}/
  docs/{architecture,adr,api,runbooks,design-system}/
  .github/workflows/
  .env.example
  .gitignore
  pnpm-workspace.yaml
  package.json
  README.md
```

Recommended root commands to implement/document: pnpm install; pnpm dev (all apps local), pnpm dev:storefront/dev:admin/dev:api; pnpm db:start, db:reset, db:types; pnpm lint; pnpm typecheck; pnpm test; pnpm test:integration; pnpm test:e2e; pnpm build. Pin adapter and package versions after spike, use root orchestrator (pnpm -r or simple scripts), no need for heavy monorepo orchestration initially. Ensure project starts from a fresh clone with README and no paid credentials using mock/dev path. Never commit .env, generated private exports or webhook payloads.

## 15. Implementation milestones and definition of done

| Milestone | Deliverable | Exit criteria |
|---|---|---|
| M0 Architecture spike | repo, versions, Next/Worker feasibility and basic API, ADR | fresh install/build; staged SSR API smoke; runtime limits measured; chosen hosting documented |
| M1 Design prototype | branded mobile/desktop homepage, product/collection screens and cart mock, admin shell | owner review, keyboard & reduced-motion pass, mock visuals explicitly labeled |
| M2 Database foundation | migrations, seeds, schemas, RLS, auth/staff bootstrap, storage | fresh reset, generated types, constraint/RLS tests and role isolation |
| M3 Catalogue/admin vertical slice | owner login + MFA, CRUD drafts/publish, variants/images/inventory/content | admin changes reflected storefront after defined freshness; publish/archival tests |
| M4 Checkout/inventory | real cart validation, quote mock, orders and atomic stock holds | concurrency and idempotency tests, immutable snapshot, guest access secure |
| M5 Razorpay test | hosted test checkout, verification, inbox/outbox, reconciliation/refund | success/failure/browser-close/duplicate/late-capture tests; no live keys |
| M6 Delivery | Quick and Domestic mock adapters + verified real test adapters if access | eligible options, quote expiry, booking/tracking, failure/unknown/retry; per-provider gates acknowledged |
| M7 Operations | admin order/fulfilment/refund/reporting, emails, audits, scheduled jobs, backups | actual workflows tested; business can operate without code; restore verified |
| M8 Release | staging UAT, SEO/a11y/performance/security; provider live acceptance | owner policy and content approval; checklist §17 signed off; production approval |

Build vertical slices (one product → checkout → payment → fulfilment), not all unrelated frontend components before database. Complete the next milestone rather than implementing all future functionality. Use ADRs when deviating from baseline; preserve contracts and record cost/security consequences.

## 16. Required tests and acceptance scenarios

Automate unit tests for cart math, tax rounding (approved policy), quote selection, role matrix, state transitions, signature helpers and Zod schemas; DB integration tests on local PostgreSQL (not mocked concurrency); API integration tests with mock provider HTTP fixtures; Playwright e2e on storefront/admin desktop and mobile.

| Scenario | Passing outcome |
|---|---|
| Anonymous catalogue | Only published products/sections; SEO metadata truthful; drafts inaccessible |
| Owner product edit | Admin publishes price/image; storefront observes after refresh/cache TTL; checkout uses new DB price |
| Staff access | Guest/customer/disabled owner/fulfilment cannot edit product price or issue refund; MFA required; cross-customer order blocked |
| Inventory race | 20 parallel attempts on one available unit → exactly one active reservation; DB invariant; no negative stock |
| Idempotency | Same checkout scoped key+body returns same order; changed body with same key rejected |
| Cart tampering | Client-sent price, fee, discount or arbitrary order total cannot change authoritative total |
| Quote expiry / mixed cart | Old quote rejected, re-quote displayed; local-only items outside zone blocked |
| Payment verification | Wrong signature, amount, currency, provider order ID or uncaptured payment cannot confirm |
| Payment event replay | 10 same verified events and callback → one commitment, one confirmation outbox |
| Expired stock + late capture | Reallocation or exception/refund review; no oversell; no false confirmation |
| Browser closed | Server reconciliation confirms correct paid order independently |
| Dispatch race / timeout | One active shipment; unknown stays visible; no blind duplicate booking |
| Shipment replay/order | Stale out-of-order status cannot regress delivered state |
| Refund | Partial/full within captured amount; concurrent duplicate blocked; explicit carrier/return handling |
| Email failure | Outbox retries bounded; order remains paid |
| Guest tracking | Guessable reference and mismatched ownership denied, invalid/expired token denied, valid safe data only |
| CMS malicious input | Script/unsafe links rejected, unauthorized changes denied, no stored XSS |
| Cache boundaries | Private response never shared cached; catalogue invalidation tested; fresh checkout |
| Accessibility & motion | Reduced-motion, keyboard navigation, contrast, form feedback, focus, responsive screen |
| Recovery | Database unavailable fails closed; restore backup into isolated env and verify records/assets |
| Cost/runtime | SSR and API benchmark under free plan incl peak, CPU and bandwidth; alert if quota risk |

## 17. Launch checklist and unresolved business questions

No live launch until responsible owner confirms each gate.

- [ ] Operating city, pickup address, hours, local coverage, preparation model/capacity, packaging profiles, holidays, product eligibility and temperature controls confirmed.
- [ ] Actual product catalogue, photos, original vector logo/engraving assets, product facts, allergen/ingredient statements, prices, net weights, shelf life, stock and brand copy approved.
- [ ] Owner-approved legal/privacy/food sale policies, tax handling and invoice format; confirm applicable requirements with qualified advisors. No placeholder or test product in storefront.
- [ ] Merchant account KYC and payment activation; verify transaction fees, settlement, capture/refund policy, website/domain requirement; real approved test transaction and reconciliation.
- [ ] Quick and Domestic API eligibility, fees/coverage, allowed chocolate shipments, test routes, carrier restrictions, tracking and fallback. If blocked, explicit owner decision to launch manual service or postpone.
- [ ] Custom domain (if purchased), DNS/TLS, sender domain verification, actual transactional emails, delivery/reply strategy; free-only demo acceptable but no guarantee live approval.
- [ ] Admin invite & MFA, permission matrix tests, RLS/guest access/CSRF/CORS/webhook tests; no secrets exposed.
- [ ] End-to-end staging orders across local and interstate mode; cancellations, failures/refund, stock race, duplicate callbacks, late payment and shipment unknown verified.
- [ ] Mobile performance, accessibility, original brand approval, no loading blocker, SEO indexable product pages and staging/admin noindex.
- [ ] Monitoring, cron, quotas, backup/restore rehearsal, incident runbook, checkout kill-switch, owner training, account and repository handover.
- [ ] Document confirmed production plan cost (domain, shipping, transaction fees, packaging, subscription/overage if applicable); consent before any paid commitment.

Open policy questions to ask the owner: Which variants ready stock vs made to order? Are customer accounts required v1? Is COD desired (currently excluded)? Is gifting personalized or fixed? Who approves refunds and dispatch? What local radius and pickup hours? Is scheduled delivery necessary? Is tax inclusive/exclusive? What happens to partially returned or melted products? What revenue and invoice reporting is required? What accessibility, privacy and retention policies apply? Who handles alerts? None prevents M0/M1 mock prototype; each blocks affected live features.

## 18. Handoff prompt for the coding agent

Paste or attach this document and the original logo and mockups. Suggested first instruction:

“Read MÉLOURA System Design Specification v1.0 in full. Treat confirmed requirements and BASELINE decisions as the implementation direction and unresolved items as launch gates. Inspect the current repository, then execute M0 and M1 only. Use a pnpm TypeScript monorepo for separate storefront, admin and Hono API. Prove the intended Cloudflare runtime; use clearly marked local mock data and provider adapters. Build the premium botanical storefront with reduced-motion support and working mock cart, plus admin shell. Do not buy domains, activate live payment/delivery, fabricate product data, or introduce paid dependencies. Create README, .env.example, architecture ADR, scripts and tests. Report exactly what runs, commands to reproduce it, decisions/limitations, and recommended M2 next steps. Keep the eventual PostgreSQL, secure checkout, real integration and owner-controlled CMS requirements intact.”

After M0/M1, instruct the agent to implement M2–M8 individually using the exit criteria. This document is a living specification: update it and decision records when the owner approves business policies or integration changes.


## M2.2 implementation references

The [database-driven architecture ADR](../adr/0002-database-driven-business-data.md) applies the owner addendum. See the [schema implementation plan](../backend/M2.2-Database-Schema.md), [data dictionary](../backend/Database-Data-Dictionary.md) and [relationship diagrams](../backend/Database-ERD.md) for the local schema and deferred decisions.
