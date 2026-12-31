export interface Bindings {
  ALLOWED_ORIGINS: string;
  APP_ENV?: string;
  RESERVATION_PROCESSOR_MODE?: string;
  RESERVATION_PROCESSOR_BATCH?: string;
  CATALOGUE_VARIANT_ORDER?: string;
  CATALOGUE_MERCHANDISING?: string;
  CATALOGUE_LIFECYCLE?: string;
  CATALOGUE_SYNC?: string;
  STAGING_API_ORIGIN?: string;
  STAGING_ADMIN_ORIGIN?: string;
  STAGING_STAFF_EMAILS?: string;
  SUPABASE_URL?: string;
  SUPABASE_PUBLISHABLE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;
  PAYMENT_MODE?: string;
  SHIPPING_MODE?: string;
  CHECKOUT_DELIVERY_TEST_SCENARIO?: string;
  EMAIL_MODE?: string;
}
export function validateBindings(env: Bindings): string[] {
  const issues: string[] = [];
  const stage = env.APP_ENV ?? 'development';
  if (
    !['development', 'test', 'staging-local', 'staging', 'production'].includes(
      stage,
    )
  )
    issues.push('APP_ENV');
  const local = stage === 'development' || stage === 'test';
  for (const key of ['PAYMENT_MODE', 'SHIPPING_MODE', 'EMAIL_MODE'] as const)
    if ((env[key] ?? 'mock') !== 'mock') issues.push(key);
  const origins = env.ALLOWED_ORIGINS?.split(',').map((x) => x.trim()) ?? [];
  if (
    !origins.length ||
    origins.some((value) => {
      try {
        const u = new URL(value);
        return !['http:', 'https:'].includes(u.protocol) || u.origin !== value;
      } catch {
        return true;
      }
    })
  )
    issues.push('ALLOWED_ORIGINS');
  if (env.SUPABASE_URL !== undefined) {
    try {
      const u = new URL(env.SUPABASE_URL);
      const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
      if (
        u.username ||
        u.password ||
        u.origin !== env.SUPABASE_URL ||
        (local
          ? !loopback || !['http:', 'https:'].includes(u.protocol)
          : loopback || u.protocol !== 'https:')
      )
        issues.push('SUPABASE_URL');
    } catch {
      issues.push('SUPABASE_URL');
    }
  }
  if (
    env.SUPABASE_SECRET_KEY &&
    !env.SUPABASE_SECRET_KEY.startsWith('sb_secret_')
  )
    issues.push('SUPABASE_SECRET_KEY');
  if (
    env.SUPABASE_PUBLISHABLE_KEY &&
    !env.SUPABASE_PUBLISHABLE_KEY.startsWith('sb_publishable_')
  )
    issues.push('SUPABASE_PUBLISHABLE_KEY');
  if (!local) {
    if (env.CHECKOUT_DELIVERY_TEST_SCENARIO !== undefined)
      issues.push('CHECKOUT_DELIVERY_TEST_SCENARIO');
    if (env.RESERVATION_PROCESSOR_MODE === 'local')
      issues.push('RESERVATION_PROCESSOR_MODE');
    const staging = 'https://emnutbzxelwmbqpbyfep.supabase.co';
    if (stage === 'production') {
      for (const key of [
        'SUPABASE_URL',
        'SUPABASE_PUBLISHABLE_KEY',
        'SUPABASE_SECRET_KEY',
      ] as const)
        if (!env[key]) issues.push(key);
      if (env.SUPABASE_URL === staging) issues.push('SUPABASE_URL');
      if (origins.some((origin) => !origin.startsWith('https://')))
        issues.push('ALLOWED_ORIGINS');
    } else if (env.SUPABASE_URL !== staging) issues.push('SUPABASE_URL');
  }
  return [...new Set(issues)];
}
