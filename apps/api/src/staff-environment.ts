import type { Bindings } from './env';

const loopback = new Set(['localhost', '127.0.0.1', '[::1]']);

function origin(value?: string) {
  try {
    const url = new URL(value ?? '');
    return url.origin === value && ['http:', 'https:'].includes(url.protocol)
      ? url
      : null;
  } catch {
    return null;
  }
}

export function staffEnvironment(env: Bindings, requestUrl: string) {
  const request = new URL(requestUrl);
  const database = origin(env.SUPABASE_URL);
  if (
    env.APP_ENV === 'development' &&
    loopback.has(request.hostname) &&
    database &&
    loopback.has(database.hostname)
  ) {
    return {
      adminOrigin: 'http://localhost:5173',
      allowsInvitation: (email: string) => email.endsWith('@example.test'),
    };
  }
  const api = origin(env.STAGING_API_ORIGIN);
  const admin = origin(env.STAGING_ADMIN_ORIGIN);
  const approved = new Set(
    env.ALLOWED_ORIGINS.split(',').map((item) => item.trim()),
  );
  const localStaging = env.APP_ENV === 'staging-local';
  if (
    (env.APP_ENV !== 'staging' && !localStaging) ||
    !api ||
    !admin ||
    !database ||
    database.protocol !== 'https:' ||
    loopback.has(database.hostname) ||
    (localStaging
      ? api.origin !== 'http://localhost:8788' ||
        admin.origin !== 'http://localhost:5174' ||
        database.origin !== 'https://emnutbzxelwmbqpbyfep.supabase.co'
      : [api, admin].some(
          (url) => url.protocol !== 'https:' || loopback.has(url.hostname),
        )) ||
    api.origin !== request.origin ||
    api.origin === admin.origin ||
    !approved.has(admin.origin) ||
    !env.SUPABASE_PUBLISHABLE_KEY ||
    !env.SUPABASE_SECRET_KEY
  )
    return null;
  const recipients = new Set(
    env.STAGING_STAFF_EMAILS?.split(',')
      .map((item) => item.trim().toLowerCase())
      .filter(Boolean),
  );
  return {
    adminOrigin: admin.origin,
    allowsInvitation: (email: string) => !localStaging && recipients.has(email),
  };
}
