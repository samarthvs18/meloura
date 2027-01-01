import { defineConfig } from '@playwright/test';

const measuring = process.env.MELOURA_BROWSER_COVERAGE === '1';
const localTls = process.env.MELOURA_E2E_TLS === '1';
if (
  localTls &&
  (!process.env.MELOURA_E2E_TLS_KEY || !process.env.MELOURA_E2E_TLS_CERT)
)
  throw new Error('Local storefront TLS requires a certificate and key path.');

export default defineConfig({
  testDir: 'tests/e2e',
  webServer: [
    {
      reuseExistingServer: !measuring && !process.env.CI,
      command: 'pnpm dev:api',
      url: 'http://127.0.0.1:8787/v1/health',
    },
    {
      reuseExistingServer: !measuring && !process.env.CI,
      command: 'pnpm dev:admin',
      env: {
        VITE_ADMIN_PRODUCT_MODE:
          process.env.MELOURA_E2E_LIVE_ADMIN === '1' ? 'live' : 'demo',
      },
      url: 'http://localhost:5173',
    },
    {
      reuseExistingServer: !measuring && !process.env.CI,
      command: measuring
        ? 'NODE_OPTIONS="--require=$PWD/scripts/qa-ssr.cjs" pnpm dev:storefront'
        : localTls
          ? 'pnpm dev:storefront --experimental-https --experimental-https-key "$MELOURA_E2E_TLS_KEY" --experimental-https-cert "$MELOURA_E2E_TLS_CERT"'
          : 'pnpm dev:storefront',
      env: {
        STOREFRONT_CATALOGUE_MODE:
          process.env.MELOURA_E2E_LIVE === '1' ? 'live' : 'demo',
      },
      url: localTls ? 'https://localhost:3000' : 'http://localhost:3000',
      ignoreHTTPSErrors: localTls,
      timeout: 120000,
    },
  ],
  use: {
    ignoreHTTPSErrors: localTls,
    browserName:
      process.env.QA_BROWSER === 'firefox'
        ? 'firefox'
        : process.env.QA_BROWSER === 'webkit'
          ? 'webkit'
          : 'chromium',
  },
});
