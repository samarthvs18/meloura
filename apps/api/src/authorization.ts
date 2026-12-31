import { createMiddleware } from 'hono/factory';
import { requestClient } from './database';
import type { Bindings } from './env';
export type StaffPermission =
  | 'catalogue.read'
  | 'catalogue.write'
  | 'catalogue.publish'
  | 'pricing.manage'
  | 'media.manage'
  | 'collection.manage'
  | 'inventory.read'
  | 'inventory.adjust'
  | 'order.read'
  | 'order.fulfil'
  | 'order.cancel'
  | 'shipment.manage'
  | 'refund.initiate'
  | 'finance.read'
  | 'coupon.manage'
  | 'content.manage'
  | 'staff.manage'
  | 'settings.manage'
  | 'audit.read';
export function requireStaff(permission: StaffPermission) {
  return createMiddleware<{
    Bindings: Bindings;
    Variables: { verifiedUserId: string; requestId: string };
  }>(async (c, next) => {
    const requestId = crypto.randomUUID();
    c.header('X-Request-Id', requestId);
    c.header('Cache-Control', 'no-store');
    const match = c.req.header('Authorization')?.match(/^Bearer ([^\s,]+)$/i);
    if (!match || match[1].length > 8192)
      return c.json({ error: { code: 'UNAUTHORIZED', requestId } }, 401);
    try {
      const token = match[1];
      const { data, error } = await requestClient(c.env).auth.getUser(token);
      if (
        error &&
        error.status !== 400 &&
        error.status !== 401 &&
        error.status !== 403
      )
        return c.json({ error: { code: 'AUTH_UNAVAILABLE', requestId } }, 503);
      if (error || !data.user)
        return c.json({ error: { code: 'UNAUTHORIZED', requestId } }, 401);
      if (
        !data.user.factors?.some(
          (factor) =>
            factor.factor_type === 'totp' && factor.status === 'verified',
        )
      )
        return c.json({ error: { code: 'FORBIDDEN', requestId } }, 403);
      const result = await requestClient(c.env, token).rpc(
        'staff_has_permission',
        { permission },
      );
      if (result.error)
        return c.json({ error: { code: 'AUTH_UNAVAILABLE', requestId } }, 503);
      if (result.data !== true)
        return c.json({ error: { code: 'FORBIDDEN', requestId } }, 403);
      c.set('verifiedUserId', data.user.id);
      c.set('requestId', requestId);
    } catch {
      return c.json({ error: { code: 'AUTH_UNAVAILABLE', requestId } }, 503);
    }
    await next();
  });
}
