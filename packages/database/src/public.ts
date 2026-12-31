import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './generated';
export interface PublicConfig {
  url?: string;
  key?: string;
}
export type DataClient = SupabaseClient<Database>;
export function publicConfiguration({ url, key }: PublicConfig) {
  if (!url || !key)
    throw Error('Supabase URL and publishable key are required.');
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || parsed.origin !== url)
      throw Error();
  } catch {
    throw Error('Invalid Supabase URL.');
  }
  if (!key.startsWith('sb_publishable_'))
    throw Error('Expected a Supabase publishable key.');
  return { url, key };
}
export const statelessAuth = {
  persistSession: false,
  autoRefreshToken: false,
  detectSessionInUrl: false,
};
export function publicClient(
  config: PublicConfig,
  options: Parameters<typeof createClient<Database>>[2] = {},
): DataClient {
  const safe = publicConfiguration(config);
  return createClient<Database>(safe.url, safe.key, {
    ...options,
    auth: { ...statelessAuth, ...options.auth },
  });
}
