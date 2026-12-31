import { createClient } from '@supabase/supabase-js';
import type { Database } from '@meloura/database';
import { publicConfiguration, statelessAuth } from '@meloura/database/public';
import { boundedFetch } from './database';
import type { Bindings } from './env';

// Only call from an explicitly authorized backend operation.
export function privilegedClient(env: Bindings) {
  const { url } = publicConfiguration({
    url: env.SUPABASE_URL,
    key: env.SUPABASE_PUBLISHABLE_KEY,
  });
  if (!env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_'))
    throw Error('SUPABASE_SECRET_KEY is required.');
  return createClient<Database>(url, env.SUPABASE_SECRET_KEY, {
    auth: statelessAuth,
    global: { fetch: boundedFetch },
  });
}
