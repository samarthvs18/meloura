import app from './index';
import { type Bindings } from './env';
import { runReservationProcessor } from './reservation-processor';

export default {
  fetch(request: Request, env: Bindings) {
    if (env.APP_ENV === 'staging')
      return new Response(null, {
        status: 403,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    return app.fetch(request, env);
  },
  async scheduled(_controller: { scheduledTime: number }, env: Bindings) {
    await runReservationProcessor(env, crypto.randomUUID());
  },
};
