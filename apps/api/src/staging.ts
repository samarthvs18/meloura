import {
  allowedPath,
  authorized,
  denied,
  isolated,
  type Stage,
} from '../../../packages/config/staging';
import type { Bindings } from './env';
import app from './index';

// Private service binding only. No scheduled export in this entry.
export default {
  async fetch(request: Request, env: Bindings & Stage) {
    const origin = request.headers.get('origin');
    const surface =
      origin === env.STAGING_ADMIN_ORIGIN ? 'admin' : 'storefront';
    if (
      !origin ||
      !allowedPath(new URL(request.url).pathname, surface) ||
      env.ALLOWED_ORIGINS !==
        [env.STAGING_STOREFRONT_ORIGIN, env.STAGING_ADMIN_ORIGIN].join(',') ||
      !env.SUPABASE_PUBLISHABLE_KEY ||
      !env.SUPABASE_SECRET_KEY ||
      env.STAGING_STAFF_EMAILS ||
      env.RESERVATION_PROCESSOR_MODE ||
      env.RESERVATION_PROCESSOR_BATCH ||
      [env.PAYMENT_MODE, env.EMAIL_MODE, env.SHIPPING_MODE].some(
        (m) => m !== 'mock',
      ) ||
      !(await authorized(request, env, surface, true))
    )
      return denied();
    return isolated(await app.fetch(request, env));
  },
};
