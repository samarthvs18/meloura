import { it, expect, vi } from 'vitest';
import app from '../../apps/api/src/index';
import { requestClient } from '../../apps/api/src/database';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';

it('restores and refreshes real MFA sessions and fails closed across a bounded Auth outage', async () => {
  const users = await Promise.all([
    syntheticStaff('manager'),
    syntheticStaff('owner'),
  ]);
  try {
    const logins = await Promise.all(
      users.map(async ({ env, email, password }) => {
        const invalid = await requestClient(env).auth.signInWithPassword({
          email,
          password: crypto.randomUUID(),
        });
        expect(invalid.data.session).toBeNull();
        const started = performance.now();
        const { session } = await elevate(env, email, password);
        const client = requestClient(env);
        const restored = await client.auth.setSession(session);
        expect(restored.error).toBeNull();
        const rotated = await client.auth.refreshSession();
        expect(rotated.error).toBeNull();
        const token = rotated.data.session!.access_token;
        const get = (path: string) =>
          app.request(
            'http://127.0.0.1:8787/v1/' + path,
            { headers: { authorization: 'Bearer ' + token } },
            env,
          );
        expect(await (await get('staff/session')).json()).toMatchObject({
          stage: 'authorized',
        });
        process.stdout.write(
          'Local concurrent login through MFA, restore and refresh ' +
            Math.round(performance.now() - started) +
            'ms\n',
        );
        return { get, client };
      }),
    );
    const real = globalThis.fetch;
    try {
      vi.stubGlobal('fetch', (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        return url.pathname.startsWith('/auth/v1/')
          ? Promise.resolve(
              Response.json(
                { message: 'Dependency unavailable' },
                { status: 503 },
              ),
            )
          : real(input, init);
      });
      for (let i = 0; i < 3; i++) {
        for (const { get } of logins) {
          for (const path of [
            'staff/session',
            'admin/orders',
            'media/manage/products',
          ]) {
            const result = await get(path);
            expect(result.status).toBe(503);
            expect(result.headers.get('x-request-id')).toMatch(
              /^[0-9a-f-]{36}$/,
            );
            expect(result.headers.get('cache-control')).toContain('no-store');
          }
        }
        expect(
          (
            await app.request(
              'http://127.0.0.1:8787/v1/catalogue/products',
              {},
              users[0].env,
            )
          ).status,
        ).toBe(200);
        if (i < 2) await new Promise((resolve) => setTimeout(resolve, 5000));
      }
    } finally {
      vi.unstubAllGlobals();
    }
    for (const [index, { get, client }] of logins.entries()) {
      expect((await get('staff/directory')).status).toBe(
        index === 1 ? 200 : 403,
      );
      expect((await client.auth.signOut()).error).toBeNull();
      expect((await client.auth.getSession()).data.session).toBeNull();
    }
  } finally {
    await Promise.all(users.map((u) => u.cleanup()));
  }
}, 45000);

it('rechecks permission after revocation while protected requests await authorization', async () => {
  const staff = await syntheticStaff('manager');
  try {
    const { session } = await elevate(staff.env, staff.email, staff.password);
    const real = globalThis.fetch;
    let resume!: () => void, waiting!: () => void;
    const gate = new Promise<void>((r) => {
      resume = r;
    });
    const ready = new Promise<void>((r) => {
      waiting = r;
    });
    const paths = [
      'admin/inventory/catalogue',
      'admin/lifecycle/bulk',
      'media/manage/preview/' + crypto.randomUUID(),
      'admin/reservation-processor',
      'media/manage/products',
      'admin/orders',
    ];
    let count = 0;
    vi.stubGlobal(
      'fetch',
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = new URL(
          input instanceof Request ? input.url : String(input),
        );
        if (url.pathname.endsWith('/rpc/staff_has_permission')) {
          if (++count === paths.length) waiting();
          await gate;
        }
        return real(input, init);
      },
    );
    const read = (path: string) =>
      app.request(
        'http://localhost:8787/v1/' + path,
        {
          method: path.endsWith('bulk') ? 'POST' : 'GET',
          headers: { authorization: 'Bearer ' + session.access_token },
        },
        staff.env,
      );
    const pending = Promise.all(paths.map(read));
    try {
      await Promise.race([
        ready,
        pending.then(() => {
          throw Error('Permission check missing');
        }),
      ]);
      expect(
        (
          await staff.db
            .from('staff_members')
            .update({ active: false })
            .eq('user_id', staff.id)
        ).error,
      ).toBeNull();
    } finally {
      resume();
      vi.unstubAllGlobals();
    }
    for (const response of await pending) expect(response.status).toBe(403);
    for (const path of paths) expect((await read(path)).status).toBe(403);
  } finally {
    vi.unstubAllGlobals();
    await staff.cleanup();
  }
}, 20000);
