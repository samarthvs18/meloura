# M4.14 sequence — hold for approval

Only local tests and read-only checks are autonomous. Each hosted write requires named authorization. Stop on any drift. Run from the repository root in a clean checkout of the approved SHA. Commands assume Node 24.24.0 and pnpm 10.34.10. Use a separate shell from development.

1. **Owner** Confirm the GitHub maintainer, Cloudflare account with Workers, zone, DNS and Zero Trust administration, and Ireland project administrator. Authenticate locally with the account UIs. Never send a password, MFA code or token in chat.
2. **Owner** Provide approved shop and admin staging hostnames, a distinct unrouted logical API host, team domain, named tester list, spending limit, maintenance window and recovery custodian. Verify available quotas and rollback access. Use no wildcard routes.
3. **Approval** Review the complete working tree including untracked files and separate earlier M4.11 edits. Approve exact commit contents and push independently. No automatic deployments. Review public visibility before publishing.
4. **Read-only** Verify the approved SHA matches both commands, inspect the matching Actions run and require the full revised check job including coverage artifacts, upgrade and protected bundles. A historical green run is insufficient.

```sh
git status --short --branch
git rev-parse HEAD
git ls-remote origin refs/heads/main
pnpm install --frozen-lockfile
pnpm qa:quick
(cd apps/api && ./node_modules/.bin/wrangler whoami)
```

5. **Approval** Freeze writes. Follow [backup and recovery](Backup-and-Recovery-Plan.md), verify the restore and compare the seven-version schema including functions and grants. No restore evidence means stop.
6. **Approved preflight** Check [all 18 files](Hosted-Migration-Review.md) against the fresh plan. Reject unexpected versions, role changes, drift or a different project.

```sh
REF=emnutbzxelwmbqpbyfep
pnpm exec supabase migration list --remote="$REF"
pnpm exec supabase db push --remote="$REF" --dry-run
```

7. **Separate migration approval** Confirm the exact project and dry-run list with the owner. Only then run `pnpm exec supabase db push --remote=emnutbzxelwmbqpbyfep`. No seed, reset, repair, force or include-all.
8. **Read-only** Repeat migration list, require 25 matching versions and empty dry run. Compare counts, business IDs, draft status, inventory initialization, membership and private buckets to the approved diff. Inspect RLS and function ACLs including anonymous cancellation denial and locked staff recheck. Keep every route dark on deviation.
9. **Access approval before exposure** Create two self-hosted Access apps for the exact shop and admin hosts covering all paths. Default deny, allow only named testers with MFA, no bypass, one-hour sessions, cache bypass, no alternate domains. Record issuer and distinct audiences. Keep DNS routes detached. The API stays service-only.
10. **Auth approval** Record prior settings. Add only the admin HTTPS origin as site URL and its /accept-invite and /reset-password URLs as exact callbacks. Review existing local redirects with owner before removal. Disable signups, require existing MFA staff. No email or activation test.
11. **Configuration approval** Follow the [register](Environment-Variable-Register.md). In the isolated release checkout populate vars in each wrangler.staging.json with the exact three origins, issuer and two audiences. Add ALLOWED_ORIGINS and SUPABASE_PUBLISHABLE_KEY to API only. Review feature flags against the schema. Keep crons empty. Verify the only config differences are reviewed public settings. Obtain SHOP and ADMIN as full HTTPS origins and PUBLISHABLE as the project publishable key through the protected build environment.

```sh
set -eu
export NEXT_PUBLIC_STAGING_MODE=read-only VITE_STAGING_MODE=read-only
export VITE_APP_URL="${ADMIN:?}" VITE_API_BASE_URL="$ADMIN"
export NEXT_PUBLIC_API_BASE_URL="${SHOP:?}" STOREFRONT_ORIGIN="$SHOP"
export NEXT_PUBLIC_SUPABASE_URL=https://emnutbzxelwmbqpbyfep.supabase.co
export VITE_SUPABASE_URL="$NEXT_PUBLIC_SUPABASE_URL"
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="${PUBLISHABLE:?}" VITE_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE"
pnpm build
OUT=$(mktemp -d)
for surface in api admin storefront; do
  (cd "apps/$surface" && ../api/node_modules/.bin/wrangler deploy --dry-run --config wrangler.staging.json --outdir "$OUT/$surface")
done
```

The synthetic Worker probe uses example.test origins baked into the CI build. Run it there with `node scripts/qa-staging.mjs "$OUT"`. Do not reuse that build for hosting. Verify release origins, sizes and absence of private values before deployment.

12. **API approval** Confirm the account, no existing routes or schedules, and no conflicting names. Deploy dark, then enter the Ireland secret interactively in the API directory only.

```sh
(cd apps/api && ./node_modules/.bin/wrangler deploy --config wrangler.staging.json)
(cd apps/api && ./node_modules/.bin/wrangler secret put SUPABASE_SECRET_KEY --config wrangler.staging.json)
```

13. **Storefront approval** Run `(cd apps/storefront && ../api/node_modules/.bin/wrangler deploy --config wrangler.staging.json)`. Verify API binding, assets and no previews.
14. **Admin approval** Run `(cd apps/admin && ../api/node_modules/.bin/wrangler deploy --config wrangler.staging.json)`. Verify Worker-first SPA fallback. After confirming Access coverage, attach only the approved custom domains through Workers → Settings → Domains & Routes. Recheck domains on every redeploy.
15. **Connectivity** Run `curl -sS -o /dev/null -w '%{http_code}\\n' "$SHOP/v1/health"` and repeat on ADMIN and /dashboard. Require Access challenge or denial before authentication. Check both signed-in health responses, SSR, admin reload, staff MFA, cache headers, logged-out denial, no alternate API route and no cross-user private media.
16. **Fixture approval withheld** Choose isolated database or enforced run scope per [security plan](Protected-Staging-Security.md). Require negative cross-run tests and cleanup rehearsal before separate authorization for any synthetic write. Current release is read-only.
17. **Schedule approval withheld** Require isolated bounded processor implementation, explicit expiry date, two unattended test cycles in isolation and monitoring ownership. No Cron activation on this release.
18. **Smoke** Verify collections, empty/error paths, assets, revision reads and protected staff session. Require denied checkout, provider calls, order mutations and guest sessions. Measure CPU, errors and cache isolation. Only after a separately approved isolation release exercise fixture commerce, cancellation, expiry, retry and reconciliation.
19. **Recovery approval** Immediately restrict access on anomalies under the agreed incident plan. Detach domains, leave the API private, stop processing and retain evidence. Restore reviewed prior Worker versions through Deployments only if schema-compatible. Follow the recovery plan for database changes.
20. **Operational QA** Record SHA, version IDs, policy and migration snapshots, anonymized timings, access matrix, defects, fixture cleanup and owner acceptance. Resolve P2 uncertainty and quality gates before a separate M5 decision.
