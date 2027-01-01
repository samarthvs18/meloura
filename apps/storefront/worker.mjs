import openNext from './.open-next/worker.js';
import { renderStream } from './src/lib/render-stream.ts';
export * from './.open-next/worker.js';
export default {
  async fetch(request, env, ctx) {
    const response = await openNext.fetch(request, env, ctx);
    return renderStream(response, ctx);
  },
};
