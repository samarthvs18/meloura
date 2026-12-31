import { publicClient, type DataClient } from '@meloura/database/public';
function config() {
  return {
    url: process.env.NEXT_PUBLIC_SUPABASE_URL,
    key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  };
}
let browser: DataClient | undefined;
export function storefrontBrowserClient() {
  if (typeof window === 'undefined') throw Error('Browser required.');
  return (browser ??= publicClient(config()));
}
export function storefrontPublicServerClient() {
  if (typeof window !== 'undefined') throw Error('Server required.');
  return publicClient(config());
}
