import { publicClient, type DataClient } from '@meloura/database/public';
let browser: DataClient | undefined;
export function adminBrowserClient() {
  if (typeof window === 'undefined') throw Error('Browser required.');
  return (browser ??= publicClient(
    {
      url: import.meta.env.VITE_SUPABASE_URL,
      key: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false,
        storageKey: 'meloura-admin-auth',
      },
    },
  ));
}
