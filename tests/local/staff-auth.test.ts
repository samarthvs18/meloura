import { expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import {
  elevate,
  testCode,
  localAuth,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
import { requestClient } from '../../apps/api/src/database';
async function localLink(email: string, path: string) {
  const { mail } = localAuth();
  for (let n = 0; n < 20; n++) {
    const list = await (
      await fetch(
        mail + '/api/v1/search?query=' + encodeURIComponent('to:' + email),
      )
    ).json();
    for (const item of list.messages ?? []) {
      const message = await (
        await fetch(mail + '/api/v1/message/' + item.ID)
      ).json();
      const content = String(message.Text || message.HTML || '').replaceAll(
        '&amp;',
        '&',
      );
      const match = content.match(
        /https?:\/\/[^\s"<>]+\/auth\/v1\/verify\?[^\s"<>]+/,
      );
      if (!match) continue;
      const verify = new URL(match[0]);
      if (!['localhost', '127.0.0.1'].includes(verify.hostname))
        throw Error('Unexpected mail origin');
      const response = await fetch(verify, { redirect: 'manual' });
      const location = response.headers.get('location');
      if (!location) continue;
      const destination = new URL(location);
      if (
        destination.origin !== 'http://localhost:5173' ||
        destination.pathname !== path
      )
        throw Error('Unexpected redirect');
      const fragment = new URLSearchParams(destination.hash.slice(1));
      const access_token = fragment.get('access_token'),
        refresh_token = fragment.get('refresh_token');
      if (access_token && refresh_token) return { access_token, refresh_token };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error('Local email link unavailable');
}
function call(
  env: ReturnType<typeof localAuth>['env'],
  token: string,
  path: string,
  method = 'GET',
  body?: object,
) {
  return app.request(
    'http://127.0.0.1:8787/v1/staff' + path,
    {
      method,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    },
    env,
  );
}
it('verifies real AAL, invite mail, activation, role changes and immediate revocation', async () => {
  const owner = await syntheticStaff('owner');
  const email = 'invite-' + crypto.randomUUID() + '@example.test';
  let invitedId: string | undefined;
  try {
    const { session, first, auth, factorId, secret } = await elevate(
      owner.env,
      owner.email,
      owner.password,
    );
    const wrong = await auth.mfa.challengeAndVerify({
      factorId,
      code: ((Number(testCode(secret)) + 137) % 1000000)
        .toString()
        .padStart(6, '0'),
    });
    expect(!!wrong.error).toBe(true);
    const low = await requestClient(owner.env).auth.signInWithPassword({
      email: owner.email,
      password: owner.password,
    });
    if (!low.data.session) throw Error('AAL1 sign-in failed');
    const invalid = await requestClient(owner.env).auth.signInWithPassword({
      email: owner.email,
      password: crypto.randomUUID(),
    });
    expect(invalid.data.session).toBeNull();
    const weak = low.data.session.access_token,
      token = session.access_token;
    expect((await call(owner.env, weak, '/directory')).status).toBe(403);
    expect(
      (await call(owner.env, first.access_token, '/directory')).status,
    ).not.toBe(200);
    expect((await call(owner.env, token, '/directory')).status).toBe(200);
    expect(
      (
        await call(owner.env, token, '/members/' + owner.id, 'PATCH', {
          action: 'revoke',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(owner.env, weak, '/invitations', 'POST', {
          email,
          role: 'manager',
        })
      ).status,
    ).toBe(403);
    expect(
      (
        await call(owner.env, token, '/invitations', 'POST', {
          email,
          role: 'manager',
        })
      ).status,
    ).toBe(201);
    expect(
      (
        await call(owner.env, token, '/invitations', 'POST', {
          email,
          role: 'manager',
        })
      ).status,
    ).toBe(409);
    const pending = await owner.db
      .from('staff_invitations')
      .select('user_id')
      .eq('email', email)
      .single();
    invitedId = pending.data?.user_id ?? undefined;
    const invite = await localLink(email, '/accept-invite');
    const invited = requestClient(owner.env).auth;
    expect((await invited.setSession(invite)).error).toBeNull();
    const password = crypto.randomUUID();
    expect((await invited.updateUser({ password })).error).toBeNull();
    const staff = await elevate(owner.env, email, password);
    expect(
      (await call(owner.env, staff.session.access_token, '/directory')).status,
    ).toBe(403);
    expect(
      (await call(owner.env, staff.session.access_token, '/accept', 'POST'))
        .status,
    ).toBe(200);
    expect(
      (await call(owner.env, staff.session.access_token, '/accept', 'POST'))
        .status,
    ).toBe(409);
    expect(
      (await call(owner.env, staff.session.access_token, '/session')).status,
    ).toBe(200);
    expect(
      (
        await call(owner.env, token, '/members/' + invitedId, 'PATCH', {
          action: 'change_role',
          role: 'fulfilment',
        })
      ).status,
    ).toBe(200);
    expect(
      (
        await call(owner.env, token, '/members/' + invitedId, 'PATCH', {
          action: 'revoke',
        })
      ).status,
    ).toBe(200);
    expect(
      await (
        await call(owner.env, staff.session.access_token, '/session')
      ).json(),
    ).toMatchObject({ stage: 'denied' });
  } finally {
    if (!invitedId)
      invitedId =
        (
          await owner.db
            .from('staff_invitations')
            .select('user_id')
            .eq('email', email)
            .maybeSingle()
        ).data?.user_id ?? undefined;
    await owner.db.from('staff_invitations').delete().eq('email', email);
    if (invitedId) await owner.db.auth.admin.deleteUser(invitedId);
    await owner.cleanup();
  }
}, 25000);
it('resets a password through captured mail and preserves the MFA gate', async () => {
  const owner = await syntheticStaff('owner');
  try {
    const { factorId, secret } = await elevate(
      owner.env,
      owner.email,
      owner.password,
    );
    const auth = requestClient(owner.env).auth;
    expect(
      (
        await auth.resetPasswordForEmail(owner.email, {
          redirectTo: 'http://localhost:5173/reset-password',
        })
      ).error,
    ).toBeNull();
    const recovery = await localLink(owner.email, '/reset-password');
    expect((await auth.setSession(recovery)).error).toBeNull();
    const password = crypto.randomUUID();
    expect((await auth.updateUser({ password })).error?.code).toBe(
      'insufficient_aal',
    );
    expect(
      (await auth.mfa.challengeAndVerify({ factorId, code: testCode(secret) }))
        .error,
    ).toBeNull();
    expect((await auth.updateUser({ password })).error).toBeNull();
    const logged = await auth.signInWithPassword({
      email: owner.email,
      password,
    });
    if (!logged.data.session) throw Error('Password reset login failed');
    expect(
      await (
        await call(owner.env, logged.data.session.access_token, '/session')
      ).json(),
    ).toMatchObject({ stage: 'verify' });
    expect(
      (await call(owner.env, logged.data.session.access_token, '/directory'))
        .status,
    ).toBe(403);
  } finally {
    await owner.cleanup();
  }
}, 25000);
