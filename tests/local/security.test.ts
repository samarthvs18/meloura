import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';
import { requestClient } from '../../apps/api/src/database';
import { privilegedClient } from '../../apps/api/src/privileged-database';
import { securityProbe } from '../../apps/api/test-support/security-probe';
it('uses actual local authenticated customer JWTs and denies staff actions', async () => {
  const status = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const endpoint = new URL(status.API_URL);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname))
    throw Error('Local stack required');
  const env = {
    APP_ENV: 'test',
    ALLOWED_ORIGINS: 'http://localhost:3000',
    SUPABASE_URL: endpoint.origin,
    SUPABASE_PUBLISHABLE_KEY: status.PUBLISHABLE_KEY,
    SUPABASE_SECRET_KEY: status.SECRET_KEY,
  };
  const elevated = privilegedClient(env);
  const users: string[] = [];
  async function customer() {
    const email = 'm24-' + crypto.randomUUID() + '@example.test',
      password = crypto.randomUUID();
    const registration = await elevated.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'owner' },
    });
    if (!registration.data.user) throw Error('Synthetic Auth setup failed');
    const id = registration.data.user.id;
    users.push(id);
    expect(
      (await elevated.from('profiles').insert({ id, name: 'Synthetic' })).error,
    ).toBeNull();
    const session = await requestClient(env).auth.signInWithPassword({
      email,
      password,
    });
    if (!session.data.session) throw Error('Synthetic Auth session failed');
    return { id, token: session.data.session.access_token };
  }
  try {
    const a = await customer(),
      b = await customer(),
      client = requestClient(env, a.token);
    expect(
      (await client.from('profiles').select('id').eq('id', a.id).single()).data,
    ).toEqual({ id: a.id });
    expect(
      (await client.from('profiles').select('id').eq('id', b.id)).data,
    ).toEqual([]);
    const denied = await client
      .from('profiles')
      .update({ name: 'Tampered' })
      .eq('id', b.id)
      .select('id');
    expect(denied.error).toBeNull();
    expect(denied.data).toEqual([]);
    expect(
      (await elevated.from('profiles').select('name').eq('id', b.id).single())
        .data,
    ).toEqual({ name: 'Synthetic' });
    expect(
      (
        await requestClient(env, b.token)
          .from('profiles')
          .select('id')
          .eq('id', b.id)
          .single()
      ).data,
    ).toEqual({ id: b.id });
    expect(
      (await client.rpc('staff_has_permission', { permission: 'staff.manage' }))
        .data,
    ).toBe(false);
    expect(
      (
        await requestClient(env).rpc('staff_has_permission', {
          permission: 'staff.manage',
        })
      ).error?.code,
    ).toBe('42501');
    expect((await securityProbe.request('/test', {}, env)).status).toBe(401);
    expect(
      (
        await securityProbe.request(
          '/test',
          { headers: { Authorization: 'Bearer ' + a.token } },
          env,
        )
      ).status,
    ).toBe(403);
  } finally {
    for (const user of users)
      expect((await elevated.auth.admin.deleteUser(user)).error).toBeNull();
  }
});
