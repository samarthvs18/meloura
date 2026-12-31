# 0001. Independent app builds and local Cloudflare validation

Use separate Next.js/OpenNext and Hono Workers and a static Vite admin build with SPA fallback for Pages. Build each from the same frozen pnpm workspace. Each frontend consumes the shared API over HTTP. Keep the database package outside the browser dependency graph.

Use Next's Node runtime with nodejs_compat for the storefront. Keep the Hono Worker on Web APIs. Both configs pin the compatibility date to 2026-04-01. The synthetic product fixture is rendered per request and uses a bundled static image. A public catalogue cache and authenticated previews require validation with their actual environments.

The lockfile records the exact dependency graph. Compare OpenNext's declared Next and Wrangler peers on upgrades. Keep Node and pnpm identical between local and CI builds. Local builds and Worker previews establish packaging and request compatibility. Approval for hosted staging, measured free-tier CPU and memory, cold-start behavior, cache freshness after real publishing and preview access control are still open. Revisit before accepting this topology for release.

## Local spike results

On macOS arm64 with Node 24.24.0 and pnpm 10.34.10, the three dev servers ran simultaneously. Chromium exercised the dynamic SSR fixture, its missing-slug response, an admin deep link and the browser-to-API origin policy. The built storefront served the fixture metadata, static image and live API status from local workerd. Wrangler dry runs reported 794.20 KiB gzipped for the storefront and 136.19 KiB for the API. These are upload sizes, not hosted runtime measurements.
