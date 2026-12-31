# M4.11 local verification

Use the pinned Node and pnpm, Docker, an idle disposable local project named meloura and the confirmed local seed. Follow the root README to initialize local bindings. Verify the API targets 127.0.0.1:54321. Never point the tests at a hosted stack. Stop unrelated listeners on 3000, 5173 and 8787 before switching Playwright modes. Preserve legitimate records.

```sh
pnpm install --offline --frozen-lockfile --store-dir ~/Library/pnpm/store
pnpm audit --json
pnpm qa:quick
pnpm db:types:check
pnpm test:db
pnpm test:catalogue:seed
pnpm exec supabase db lint --local --schema public --fail-on error
pnpm exec supabase db diff --local --schema public
node scripts/qa-catalogue-restore.mjs
for n in 1 2 3; do pnpm test:supabase tests/local/shared-reservations.test.ts || exit 1; done
MELOURA_QA_LOCAL=1 MELOURA_M49_RESTORE=1 MELOURA_TEST_CONFIRMED_CATALOGUE=1 pnpm qa:coverage --maxWorkers=1 --coverage.reporter=json --coverage.reporter=html
node scripts/coverage-gaps.mjs
pnpm test:e2e --workers=1
```

Start `pnpm qa:expiry-worker` separately on 8789 with the verified loopback configuration. The test calls the local scheduled endpoint explicitly. Stop that Worker when done.

```sh
export MELOURA_E2E_LIVE_ADMIN=1 MELOURA_E2E_LIVE=1 MELOURA_M42_SHARED_STOCK=1 MELOURA_M47_ORDERS=1
pnpm test:e2e tests/e2e/live-lifecycle.spec.ts --workers=1 --repeat-each=3
pnpm test:e2e tests/e2e/live-merchandising.spec.ts --workers=1 --repeat-each=3
MELOURA_M48_EXPIRY=1 pnpm test:e2e tests/e2e/live-*.spec.ts tests/e2e/staff-auth.spec.ts --workers=1
MELOURA_M49_ACCEPTANCE=1 pnpm test:e2e tests/e2e/live-catalogue-sync.spec.ts --workers=1
unset MELOURA_E2E_LIVE_ADMIN MELOURA_E2E_LIVE MELOURA_M42_SHARED_STOCK MELOURA_M47_ORDERS
pnpm build
pnpm --filter @meloura/admin build
```

For isolated preview, keep `pnpm dev:api` running on 8787, start `pnpm --filter @meloura/storefront exec wrangler dev --port 8772 --inspector-port 9252 --ip 127.0.0.1` separately and run `node scripts/qa-preview.mjs`. It checks private session responses and mobile rendering in Chromium, Firefox and WebKit.

The catalogue rehearsal streams an archive from the local Docker database and restores only two data sets into temporary tables under rollback. It requires an idle seed of four products and twenty variants. Stop if those counts differ. The synthetic order recovery is separate. Neither script is a hosted disaster recovery tool.

## Interpreting the reports

- Open the local ignored coverage/index.html after the combined Vitest run. The committed coverage.tsv records hit counts and denominators per app, package, domain and file. Percentages round to the nearest hundredth. Vitest text truncates them.
- gaps.tsv identifies uncovered function locations, branch locations and IDs, missed statement lines and probable error paths. Error detection scans missed lines for failure terms and status codes. Inspect context in HTML for multiline expressions. Coordinates are one-based lines and zero-based columns. A missing implicit branch location falls back to the parent branch location.
- Each file maps once to its first matching path category in scripts/coverage-gaps.mjs. Shared catalogue modules also contain inventory logic. Domain percentages approximate code organization. Direct SQL and external Worker execution are outside this counter.
- The denominator covers TS and TSX in app and package src directories plus packages/config/public-env.ts. Design tokens are CSS. Build files, tooling and JS executed in browser processes have no separate instrumentation. The ESLint ignore handles generated HTML report scripts only.
