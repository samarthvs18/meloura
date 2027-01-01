import worker from './worker.mjs';
import { edge } from '../../packages/config/staging.ts';
export * from './worker.mjs';
export default {
  fetch(request, env, ctx) {
    return edge(request, env, 'storefront', (service) =>
      worker.fetch(request, { ...env, API: service }, ctx),
    );
  },
};
