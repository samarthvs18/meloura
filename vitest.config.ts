import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    coverage: {
      include: [
        'apps/*/src/**/*.{ts,tsx}',
        'packages/*/src/**/*.{ts,tsx}',
        'packages/config/public-env.ts',
        'packages/config/staging.ts',
        'apps/admin/staging.ts',
        'apps/storefront/staging.mjs',
      ],
    },
    include: [
      'tests/integration/**/*.test.ts',
      ...(process.env.MELOURA_QA_LOCAL === '1'
        ? ['tests/local/**/*.test.ts']
        : []),
    ],
    testTimeout: process.env.MELOURA_QA_LOCAL === '1' ? 15000 : undefined,
  },
});
