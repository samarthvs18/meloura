import app from './index';
import { type Bindings } from './env';
import { runReservationProcessor } from './reservation-processor';

export default {
  fetch: app.fetch,
  async scheduled(_controller: { scheduledTime: number }, env: Bindings) {
    await runReservationProcessor(env, crypto.randomUUID());
  },
};
