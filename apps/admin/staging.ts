import { edge } from '../../packages/config/staging';
type Env = Parameters<typeof edge>[1] & {
  ASSETS: { fetch(r: Request): Promise<Response> };
};
export default {
  fetch(request: Request, env: Env) {
    return edge(request, env, 'admin', () => env.ASSETS.fetch(request));
  },
};
