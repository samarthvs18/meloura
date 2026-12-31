import { validatePublicEnv } from '../../packages/config/public-env';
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
export default config;
