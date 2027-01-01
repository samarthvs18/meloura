import { resolve } from 'node:path';
import {
  validatePublicEnv,
  validateStageBuild,
} from '../../packages/config/public-env';
validateStageBuild(
  process.env.NEXT_PUBLIC_STAGING_MODE,
  process.env.STOREFRONT_ORIGIN,
  process.env.NEXT_PUBLIC_API_BASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
validatePublicEnv(
  {
    NEXT_PUBLIC_API_BASE_URL: process.env.NEXT_PUBLIC_API_BASE_URL,
    STOREFRONT_ORIGIN: process.env.STOREFRONT_ORIGIN,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  },
  process.env.NODE_ENV !== 'production',
);
import type { NextConfig } from 'next';
const config: NextConfig = {
  transpilePackages: ['@meloura/api-client', '@meloura/contracts'],
};
if (
  process.env.NODE_ENV === 'development' &&
  process.env.MELOURA_BROWSER_COVERAGE === '1'
) {
  const loader = resolve(process.cwd(), '../../scripts/qa-instrument.cjs');
  config.turbopack = {
    rules: {
      '*.ts': { condition: { not: 'foreign' }, loaders: [loader] },
      '*.tsx': { condition: { not: 'foreign' }, loaders: [loader] },
    },
  };
}
export default config;
