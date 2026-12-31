import { reservationProcessorRoutes } from './reservation-processor';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { healthResponse } from '@meloura/contracts';
import { validateBindings, type Bindings } from './env';
import { requestClient, dependencyError } from './database';
import { mediaRoutes } from './media/routes';
import {
  catalogueAdminRoutes,
  cataloguePublicRoutes,
} from './catalogue/routes';
import { cartRoutes } from './cart';
import { adminOrderRoutes } from './orders';
import { staffRoutes } from './staff';
const app = new Hono<{ Bindings: Bindings }>();
app.use('/v1/*', async (c, next) => {
  const issues = validateBindings(c.env);
  if (issues.length)
    return c.json(
      { error: 'Invalid API configuration', variables: issues },
      503,
    );
  await next();
});
app.use('/v1/*', (c, next) =>
  cors({
    origin: c.env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim()),
    allowMethods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowHeaders: ['Authorization', 'Content-Type'],
  })(c, next),
);
app.get('/v1/health', (c) =>
  c.json(
    healthResponse.parse({ data: { status: 'ok', service: 'meloura-api' } }),
  ),
);
app.get('/v1/local-readiness', async (c) => {
  if (
    c.env.APP_ENV !== 'development' ||
    !['localhost', '127.0.0.1', '[::1]'].includes(new URL(c.req.url).hostname)
  )
    return c.notFound();
  c.header('Cache-Control', 'no-store');
  try {
    const client = requestClient(c.env);
    const result = await client.storage.listBuckets();
    if (result.error)
      return c.json(
        {
          status: dependencyError(
            Number(
              'statusCode' in result.error ? result.error.statusCode : 0,
            ) || undefined,
          ),
        },
        503,
      );
    return c.json({ status: 'ready' });
  } catch {
    return c.json({ status: 'unavailable' }, 503);
  }
});
app.route('/v1/cart', cartRoutes);
app.route('/v1/admin/orders', adminOrderRoutes);
app.route('/v1/admin/reservation-processor', reservationProcessorRoutes);
app.route('/v1/staff', staffRoutes);
app.route('/v1/media', mediaRoutes);
app.route('/v1/catalogue', cataloguePublicRoutes);
app.route('/v1/admin', catalogueAdminRoutes);
export default app;
