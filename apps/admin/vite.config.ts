import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { validatePublicEnv } from '../../packages/config/public-env.ts';
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  validatePublicEnv(
    {
      VITE_API_BASE_URL: env.VITE_API_BASE_URL,
      VITE_APP_URL: env.VITE_APP_URL,
      VITE_SUPABASE_URL: env.VITE_SUPABASE_URL,
      VITE_SUPABASE_PUBLISHABLE_KEY: env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    mode !== 'production' && mode !== 'staging-local',
  );
  if (mode === 'staging-local') {
    const database = new URL(env.VITE_SUPABASE_URL ?? 'about:blank');
    if (
      env.VITE_API_BASE_URL !== 'http://localhost:8788' ||
      env.VITE_APP_URL !== 'http://localhost:5174' ||
      database.origin !== 'https://emnutbzxelwmbqpbyfep.supabase.co' ||
      env.VITE_SUPABASE_URL !== database.origin ||
      !env.VITE_SUPABASE_PUBLISHABLE_KEY
    )
      throw Error(
        'The approved staging project and exact local staging URLs are required.',
      );
  }
  return { plugins: [react()] };
});
