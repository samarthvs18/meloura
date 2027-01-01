import { createRemoteJWKSet, jwtVerify } from 'jose';

export type Surface = 'storefront' | 'admin';
export interface Stage {
  APP_ENV?: string;
  STAGING_API_ORIGIN?: string;
  STAGING_ADMIN_ORIGIN?: string;
  STAGING_STOREFRONT_ORIGIN?: string;
  ACCESS_ISSUER?: string;
  ACCESS_ADMIN_AUD?: string;
  ACCESS_STOREFRONT_AUD?: string;
  STAGING_CAPABILITY?: string;
}
type Service = { fetch(request: Request): Promise<Response> };
export const denied = () =>
  new Response(null, {
    status: 403,
    headers: { 'Cache-Control': 'private, no-store' },
  });
const assertion = 'Cf-Access-Jwt-Assertion';
const keys = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export function validStage(e: Stage) {
  const origins = [
    e.STAGING_API_ORIGIN,
    e.STAGING_ADMIN_ORIGIN,
    e.STAGING_STOREFRONT_ORIGIN,
  ];
  return (
    e.APP_ENV === 'staging' &&
    e.STAGING_CAPABILITY === 'read-only' &&
    origins.every(
      (o) =>
        o &&
        /^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/.test(o) &&
        !o.endsWith('.localhost'),
    ) &&
    new Set(origins).size === 3 &&
    /^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(
      e.ACCESS_ISSUER ?? '',
    ) &&
    [e.ACCESS_ADMIN_AUD, e.ACCESS_STOREFRONT_AUD].every((a) =>
      /^[a-f0-9]{64}$/.test(a ?? ''),
    ) &&
    e.ACCESS_ADMIN_AUD !== e.ACCESS_STOREFRONT_AUD
  );
}
function origin(e: Stage, s: Surface) {
  return s === 'admin' ? e.STAGING_ADMIN_ORIGIN : e.STAGING_STOREFRONT_ORIGIN;
}
export async function authorized(
  r: Request,
  e: Stage,
  s: Surface,
  api = false,
) {
  const issuer = e.ACCESS_ISSUER;
  const token = r.headers.get(assertion);
  const audience = s === 'admin' ? e.ACCESS_ADMIN_AUD : e.ACCESS_STOREFRONT_AUD;
  if (
    !issuer ||
    !audience ||
    !token ||
    token.length > 16384 ||
    !validStage(e) ||
    new URL(r.url).origin !== (api ? e.STAGING_API_ORIGIN : origin(e, s)) ||
    (r.headers.has('Origin') && r.headers.get('Origin') !== origin(e, s)) ||
    !['GET', 'HEAD'].includes(r.method)
  )
    return false;
  try {
    let set = keys.get(issuer);
    if (!set) {
      set = createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), {
        timeoutDuration: 3000,
      });
      keys.set(issuer, set);
    }
    const { payload } = await jwtVerify(token, set, {
      issuer,
      audience,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat', 'email'],
    });
    return (
      typeof payload.sub === 'string' &&
      !!payload.sub &&
      typeof payload.email === 'string' &&
      !!payload.email &&
      payload.iat! <= Math.floor(Date.now() / 1000) + 30
    );
  } catch {
    return false;
  }
}
export function isolated(response: Response) {
  const result = new Response(response.body, response);
  result.headers.set('Cache-Control', 'private, no-store');
  result.headers.set('X-Robots-Tag', 'noindex, nofollow');
  return result;
}
export function allowedPath(path: string, s: Surface) {
  if (/%|\\|\/\//.test(path)) return false;
  return (
    path === '/v1/health' ||
    /^\/v1\/(catalogue|media\/(public|cover))\//.test(path) ||
    (s === 'admin' &&
      /^\/v1\/(staff\/(session|directory)$|media\/manage\/|admin\/(products|collections|categories|lifecycle|merchandising)(\/|$))/.test(
        path,
      ))
  );
}
export async function edge(
  r: Request,
  e: Stage & { API?: Service },
  s: Surface,
  render: (service: Service) => Promise<Response>,
) {
  if (!e.API || !(await authorized(r, e, s))) return denied();
  const url = new URL(r.url);
  const service: Service = {
    async fetch(req) {
      const target = new URL(req.url);
      if (
        target.origin !== origin(e, s) ||
        !allowedPath(target.pathname, s) ||
        !['GET', 'HEAD'].includes(req.method)
      )
        return denied();
      const headers = new Headers({
        [assertion]: r.headers.get(assertion)!,
        Origin: origin(e, s)!,
      });
      for (const name of [
        'accept',
        'if-none-match',
        ...(s === 'admin' ? ['authorization'] : []),
      ]) {
        const value = req.headers.get(name);
        if (value) headers.set(name, value);
      }
      return e.API!.fetch(
        new Request(e.STAGING_API_ORIGIN + target.pathname + target.search, {
          method: req.method,
          headers,
          redirect: 'manual',
          signal: req.signal,
        }),
      );
    },
  };
  if (url.pathname.startsWith('/v1/')) return isolated(await service.fetch(r));
  if (/^\/api\/(cart|order|checkout)(\/|$)/.test(url.pathname)) return denied();
  return isolated(await render(service));
}
