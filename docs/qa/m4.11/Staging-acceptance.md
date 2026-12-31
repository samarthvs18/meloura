# Ireland staging preflight and execution plan

## Evidence obtained without hosted writes

30 December 2026. Supabase project Meloura, ref `emnutbzxelwmbqpbyfep`, eu-west-1. The primary branch carries the platform label production. The owner designated this project for staging only. Stop on any identity mismatch. Never use it as the future production database.

- PASS identity and migration inventory. Local and remote share versions 20261225000001 through 20261226000003 (seven files). Seventeen later local versions have no remote counterpart. The first implicit linked lookup failed. An explicit reference succeeded.
- PASS limited metadata checks. 39 public ordinary tables, zero without RLS, zero unvalidated public constraints, one Storage policy, no public buckets, one verified TOTP factor. These totals do not establish policy semantics, current owner role, application MFA enforcement or absence of manual schema drift.
- PASS object name comparison. The hosted catalog matched all 39 public table names, 4 public function names and 20 public and Storage policy names parsed from the first seven migrations. The public constraint inventory contained 245 entries. This name comparison does not compare bodies, grants, signatures or predicate definitions.
- NOT TESTED full schema diff against a seven-migration reference, current callback allowlist, object download isolation, hosted cache, CPU, quotas, latency, scheduler, alerts and recovery. No hosted data fixtures were created.
- BLOCKED live commerce. The API inventory, cart and order paths and the storefront checkout and order routes enforce local boundaries. The scheduled processor also requires local mode and a loopback database. Supplying hosted credentials or adding Cron alone cannot enable them. Keep all gates until a separately approved protected-staging implementation and negative tests exist.

Read-only checks can be repeated with an authenticated CLI. Filter project listing output locally. Never commit raw account output.

```sh
pnpm exec supabase projects list -o json
pnpm exec supabase migration list --remote=emnutbzxelwmbqpbyfep
pnpm exec supabase db query --read-only --remote=emnutbzxelwmbqpbyfep "
select tablename as name,'table' as kind from pg_tables where schemaname='public'
union all select tablename||'.'||policyname,'policy' from pg_policies where schemaname in ('public','storage')
union all select proname,'function' from pg_proc where pronamespace='public'::regnamespace
union all select conrelid::regclass::text||'.'||conname,'constraint' from pg_constraint where connamespace='public'::regnamespace order by kind,name"
pnpm exec supabase db query --read-only --remote=emnutbzxelwmbqpbyfep "
select
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r') tables,
 (select count(*) from pg_class where relnamespace='public'::regnamespace and relkind='r' and not relrowsecurity) without_rls,
 (select count(*) from pg_constraint where connamespace='public'::regnamespace and not convalidated) invalid_constraints,
 (select count(*) from pg_policies where schemaname='storage') storage_policies,
 (select count(*) from storage.buckets where public) public_buckets,
 (select count(*) from auth.mfa_factors where status='verified' and factor_type='totp') verified_totp"
```

## Before approving changes

1. Owner confirms staging reference, protected hostnames for all three apps, authorized testers, exact callback URLs, test window, data retention and rollback owner. Use Supabase project read access for preflight and a separately authorized migration operator for database writes. Use Cloudflare account access limited to the staging Workers, Pages project, Access and required DNS. GitHub CI requires repository workflow access. Enter MFA privately.
2. Engineer compares a disposable replay of the first seven migrations with hosted definitions, including grants, constraints, triggers, functions and policies. Stop for unexplained differences. Check actual Supabase database, object, egress and Auth usage and Cloudflare Worker CPU, requests, Cron, builds and Access quotas. Compare current dashboard limits against measured peak plus headroom. Free-tier compatibility remains unproven. Stop before any paid change.
3. Before hosted changes, require a verified logical backup, separate private object manifest and copies, Auth settings and prior runtime revisions. Restore to a disposable target, compare counts, relational constraints, RLS and representative object checksums. Keep exports encrypted outside Git. A local partial archive is insufficient.

## Separate approval gates

1. **Database.** After backup and diff review, apply the existing files under supabase/migrations in timestamp order only. Run 20261227000001–08 (catalogue through revisions), 20261228000001–02 (loose stock), 20261229000001–06 (inventory operations through orders), then 20261230000001 (processor). Verify history, grants and database types between batches. Do not reseed, reset or infer physical counts. Stop on any mismatch.
2. **Protected infrastructure.** Require access controls on preview and direct worker URLs before exposing applications. Use dedicated staging policies and service identity for server calls. Keep public discovery disabled. Configure API Worker with APP_ENV=staging, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, SUPABASE_SECRET_KEY, ALLOWED_ORIGINS, STAGING_API_ORIGIN, STAGING_ADMIN_ORIGIN and STAGING_STAFF_EMAILS. Use exact HTTPS origins. Keep PAYMENT_MODE, SHIPPING_MODE and EMAIL_MODE at mock. Leave CHECKOUT_DELIVERY_TEST_SCENARIO, RESERVATION_PROCESSOR_MODE and RESERVATION_PROCESSOR_BATCH unset. Only after the corresponding migrations and verification set CATALOGUE_VARIANT_ORDER, CATALOGUE_MERCHANDISING, CATALOGUE_LIFECYCLE and CATALOGUE_SYNC to enabled.
3. **Deployments.** Approve staging-only bindings and deploy the API first. Confirm /v1/health and catalogue, allowed and denied browser origins and 401 before authentication. Deploy the OpenNext storefront Worker with nodejs_compat, ASSETS, STOREFRONT_ORIGIN, NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Deploy the Vite admin dist to a separate protected Pages project with SPA fallback, VITE_APP_URL, VITE_API_BASE_URL, VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY. Never place a private key in either frontend. Verify that direct origin access cannot bypass protection.
4. **Owner interaction.** Review existing localhost:5174 settings. Separately approve the hosted admin site URL and exact /accept-invite and /reset-password callbacks. Confirm pre-MFA denial, valid TOTP access, refresh, sign-out and revocation. Verify private media denial without access and authorized access with a designated test object. No real emails.
5. **Commerce and scheduler.** Only after separate implementation approval, exercise isolated unpublished synthetic records accessible solely to the protected test scope. Verify Secure HttpOnly guest cookies, cross-session privacy, no-store, competing holds, unpaid orders, cancellation and expiry. Approve a bounded staging trigger separately. Observe two independent automatic cycles with browsers closed, one release per hold, no on-hand drift and correct review handling. Measure p50/p95, CPU, errors, backlog and retries. No real providers.
6. **Recovery.** Disable the trigger and restrict access on anomalous writes, auth failure, quota pressure or stock mismatch. Preserve evidence and restore compatible runtime revisions. Repair persisted state through reviewed forward migrations. Reconcile allocations, events and inventory before reopening. Remove only approved fixture IDs and objects, compare baseline counts and retain required audit evidence. Restore a database only under separate incident authorization.
