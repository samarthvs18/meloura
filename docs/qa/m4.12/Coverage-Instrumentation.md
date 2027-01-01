# Measurement protocol

Vitest collects V8 execution inside its own workers. Previously Playwright launched Chromium, Next and Vite as separate processes with no counter handoff. Importing a client module into Vitest does not measure rendering, hydration or events. PostgreSQL execution is also outside that process.

Run from the root on Node 24.24.0 and pnpm 10.34.10, with local Supabase running, local bindings and seeded synthetic-compatible catalogue. Use a fresh checkout or move any prior coverage/runtime directory outside the repository before collecting. Never mix revisions or run these lanes concurrently against shared fixtures.

```sh
pnpm --filter @meloura/api build
MELOURA_M412_HANDLER=1 MELOURA_QA_LOCAL=1 MELOURA_M49_RESTORE=1 MELOURA_M412_RECOVERY=1 MELOURA_TEST_CONFIRMED_CATALOGUE=1 pnpm qa:coverage --maxWorkers=1 --coverage.reportsDirectory=coverage/v8 --coverage.reporter=json
node scripts/coverage-gaps.mjs --m412
MELOURA_BROWSER_COVERAGE=1 pnpm test:e2e --workers=1
node scripts/qa-runtime-report.cjs > coverage/demo.tsv
```

For additional runtime evidence use the live flags in the milestone report with MELOURA_BROWSER_COVERAGE=1 before regenerating the runtime report. Record any failures separately. Do not treat executed counters as passing assertions.

- V8 covers API, packages, direct storefront handlers and integration tests. The V8 TSV rounds from raw counts. The console truncates. Use the console consistently for milestone comparisons.
- The opt-in Next development Turbopack loader and Vite development pre-transform use Istanbul on original TS and TSX, emitting source maps before transpilation. The browser fixture captures pagehide and final open pages. Additional guest contexts use pagehide. Node preload snapshots SSR counters periodically and on normal exit. Sudden process kills or pages closed before binding delivery can undercount. SSR includes development server evaluation.
- Each original source path is counted once per lane. Re-instrument all application src files including unvisited files at zero. Reject mismatched locations and unknown source keys. Combine matching counters by logical union. Generated assets, bundles and source maps are never imported as first-party execution. The runtime denominator covers storefront, admin and shared src packages. The separate Worker entry is exercised by preview. Config and API belong to V8. No SQL or cross-engine blended percentage.
- Production builds do not activate the loader or preload. CI publishes summary JSON and TSV only. Never upload traces, the local env, database dumps or raw authenticated browser state. Coverage is a diagnostic, not an authorization check.
