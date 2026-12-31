import js from '@eslint/js';
import ts from 'typescript-eslint';
export default ts.config(
  {
    ignores: [
      'coverage/**',
      '**/.next/**',
      '**/.open-next/**',
      '**/.wrangler/**',
      '**/dist/**',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...ts.configs.recommended,
  {
    files: [
      'apps/{admin,storefront}/**/*.{ts,tsx}',
      'packages/{contracts,api-client}/**/*.ts',
    ],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            '@meloura/api',
            '@meloura/api/*',
            '**/packages/database/**',
            '**/apps/api/**',
            '**/api/src/**',
          ],
        },
      ],
    },
  },
);
