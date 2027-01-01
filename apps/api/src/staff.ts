import { Hono } from 'hono';
import { id, invitationInput, staffMutation } from '@meloura/contracts';
import { requestClient } from './database';
import { privilegedClient } from './privileged-database';
import { requireStaff } from './authorization';
import type { Bindings } from './env';

import { staffEnvironment } from './staff-environment';
export const staffRoutes = new Hono<{
  Bindings: Bindings;
  Variables: {
    verifiedUserId: string;
    requestId: string;
    staffEnvironment: NonNullable<ReturnType<typeof staffEnvironment>>;
  };
}>();
staffRoutes.use('*', async (c, next) => {
  const settings = staffEnvironment(c.env, c.req.url);
  if (!settings) return c.notFound();
  c.set('staffEnvironment', settings);
  c.header('Cache-Control', 'no-store');
  await next();
});
staffRoutes.onError((_err, c) =>
  c.json({ error: 'Staff operation unavailable' }, 503),
);
staffRoutes.get('/session', async (c) => {
  const token = c.req
    .header('Authorization')
    ?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!token || token.length > 8192)
    return c.json({ error: 'Unauthorized' }, 401);
  const publicDb = requestClient(c.env);
  const started = Date.now();
  const requestId = crypto.randomUUID();
  c.header('X-Request-Id', requestId);
  const verified = await publicDb.auth.getUser(token);
  if (verified.error && ![400, 401, 403].includes(verified.error.status ?? 0)) {
    globalThis.console.warn(
      JSON.stringify({
        event: 'staff_verification_unavailable',
        requestId,
        status: verified.error.status ?? 0,
        elapsedMs: Date.now() - started,
      }),
    );
    return c.json(
      { error: 'Staff authentication temporarily unavailable' },
      503,
    );
  }
  if (verified.error || !verified.data.user)
    return c.json({ error: 'Unauthorized' }, 401);
  const user = verified.data.user;
  const db = privilegedClient(c.env);
  const membership = await db
    .from('staff_members')
    .select('role,active,finance_allowed,refund_allowed')
    .eq('user_id', user.id)
    .maybeSingle();
  if (membership.error) return c.json({ error: 'Staff unavailable' }, 503);
  const member = membership.data;
  if (!member?.active) {
    const invitation = await db
      .from('staff_invitations')
      .select('id')
      .eq('user_id', user.id)
      .eq('email', user.email?.toLowerCase() ?? '')
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .limit(1)
      .maybeSingle();
    if (invitation.error) return c.json({ error: 'Staff unavailable' }, 503);
    if (!invitation.data || member)
      return c.json({
        stage: 'denied',
        role: null,
        finance: false,
        refund: false,
      });
  }
  const assurance =
    await publicDb.auth.mfa.getAuthenticatorAssuranceLevel(token);
  if (assurance.error || !assurance.data)
    return c.json({ error: 'Assurance unavailable' }, 503);
  const { currentLevel, nextLevel } = assurance.data;
  const elevated = currentLevel === 'aal2' && nextLevel === 'aal2';
  const stage = elevated
    ? member
      ? 'authorized'
      : 'accept'
    : nextLevel === 'aal2'
      ? 'verify'
      : 'enroll';
  return c.json({
    stage,
    role: stage === 'authorized' ? (member?.role ?? null) : null,
    finance:
      stage === 'authorized' &&
      (member?.role === 'owner' || !!member?.finance_allowed),
    refund:
      stage === 'authorized' &&
      (member?.role === 'owner' || !!member?.refund_allowed),
  });
});
staffRoutes.post('/accept', async (c) => {
  const token = c.req
    .header('Authorization')
    ?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!token || token.length > 8192)
    return c.json({ error: 'Unauthorized' }, 401);
  const client = requestClient(c.env);
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user?.email_confirmed_at || !data.user.email)
    return c.json({ error: 'Unauthorized' }, 401);
  const assurance = await client.auth.mfa.getAuthenticatorAssuranceLevel(token);
  if (
    assurance.error ||
    assurance.data.currentLevel !== 'aal2' ||
    assurance.data.nextLevel !== 'aal2' ||
    !assurance.data.currentAuthenticationMethods.some((m) =>
      typeof m === 'string' ? m === 'password' : m.method === 'password',
    )
  )
    return c.json({ error: 'Password sign-in and MFA required' }, 403);
  const result = await privilegedClient(c.env).rpc('staff_accept_invitation', {
    actor: data.user.id,
    verified_email: data.user.email,
    correlation_id: crypto.randomUUID(),
  });
  return result.error
    ? c.json({ error: 'Invitation unavailable' }, 409)
    : c.json({ ok: true });
});
staffRoutes.get('/directory', requireStaff('staff.manage'), async (c) => {
  const db = privilegedClient(c.env);
  const [members, invitations] = await Promise.all([
    db
      .from('staff_members')
      .select('user_id,role,active')
      .order('user_id')
      .limit(100),
    db
      .from('staff_invitations')
      .select('id,email,role,status,expires_at')
      .order('created_at', { ascending: false })
      .limit(100),
  ]);
  if (members.error || invitations.error)
    return c.json({ error: 'Directory unavailable' }, 503);
  return c.json({ members: members.data, invitations: invitations.data });
});
staffRoutes.post('/invitations', requireStaff('staff.manage'), async (c) => {
  const parsed = invitationInput.safeParse(
    await c.req.json().catch(() => null),
  );
  if (
    !parsed.success ||
    !c.get('staffEnvironment').allowsInvitation(parsed.data.email.toLowerCase())
  )
    return c.json({ error: 'Invitation recipient is not approved' }, 400);
  const db = privilegedClient(c.env),
    email = parsed.data.email.toLowerCase();
  const fresh = await db
    .from('staff_invitations')
    .insert({
      email,
      role: parsed.data.role,
      invited_by: c.get('verifiedUserId'),
    })
    .select('id')
    .single();
  if (fresh.error)
    return c.json(
      { error: 'An open invitation already exists or could not be saved' },
      409,
    );
  const sent = await db.auth.admin.inviteUserByEmail(email, {
    redirectTo: c.get('staffEnvironment').adminOrigin + '/accept-invite',
  });
  const updated = await db
    .from('staff_invitations')
    .update({
      status: sent.error ? 'failed' : 'pending',
      user_id: sent.data.user?.id ?? null,
    })
    .eq('id', fresh.data.id)
    .eq('status', 'sending')
    .select('id')
    .maybeSingle();
  if (updated.error || !updated.data)
    return c.json({ error: 'Invitation needs reconciliation' }, 503);
  const audit = await db.from('audit_logs').insert({
    actor_id: c.get('verifiedUserId'),
    actor_type: 'staff',
    action: sent.error ? 'staff_invite_failed' : 'staff_invite_created',
    entity_type: 'staff_invitations',
    entity_id: fresh.data.id,
    request_id: c.get('requestId'),
  });
  if (audit.error)
    return c.json({ error: 'Invitation audit needs review' }, 503);
  return sent.error
    ? c.json({ error: 'Unable to invite this address' }, 409)
    : c.json({ ok: true }, 201);
});
staffRoutes.post(
  '/invitations/:id/:action',
  requireStaff('staff.manage'),
  async (c) => {
    const key = id.safeParse(c.req.param('id')),
      action = c.req.param('action');
    if (!key.success || !['cancel', 'resend'].includes(action))
      return c.json({ error: 'Invalid invitation operation' }, 400);
    const db = privilegedClient(c.env);
    const current = await db
      .from('staff_invitations')
      .select('email,status')
      .eq('id', key.data)
      .maybeSingle();
    if (
      current.error ||
      !current.data ||
      !['pending', 'failed', 'sending'].includes(current.data.status) ||
      !c
        .get('staffEnvironment')
        .allowsInvitation(current.data.email.toLowerCase())
    )
      return c.json({ error: 'Invitation unavailable' }, 409);
    if (action === 'resend' && current.data.status === 'sending')
      return c.json(
        { error: 'Cancel the incomplete invitation before retrying' },
        409,
      );
    const claim = await db
      .from('staff_invitations')
      .update({ status: action === 'cancel' ? 'cancelled' : 'sending' })
      .eq('id', key.data)
      .eq('status', current.data.status)
      .select('id')
      .maybeSingle();
    if (claim.error || !claim.data)
      return c.json({ error: 'Invitation changed' }, 409);
    let failed = false;
    if (action === 'resend') {
      const sent = await db.auth.admin.inviteUserByEmail(current.data.email, {
        redirectTo: c.get('staffEnvironment').adminOrigin + '/accept-invite',
      });
      failed = !!sent.error;
      const saved = await db
        .from('staff_invitations')
        .update({
          status: failed ? 'failed' : 'pending',
          user_id: sent.data.user?.id ?? null,
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        })
        .eq('id', key.data)
        .eq('status', 'sending')
        .select('id')
        .maybeSingle();
      if (saved.error || !saved.data)
        return c.json({ error: 'Invitation needs reconciliation' }, 503);
    }
    const audit = await db.from('audit_logs').insert({
      actor_id: c.get('verifiedUserId'),
      actor_type: 'staff',
      action: 'staff_invite_' + (failed ? 'failed' : action),
      entity_type: 'staff_invitations',
      entity_id: key.data,
      request_id: c.get('requestId'),
    });
    if (audit.error)
      return c.json({ error: 'Invitation audit needs review' }, 503);
    return failed
      ? c.json({ error: 'Unable to resend this invitation' }, 409)
      : c.json({ ok: true });
  },
);
staffRoutes.patch('/members/:id', requireStaff('staff.manage'), async (c) => {
  const key = id.safeParse(c.req.param('id')),
    change = staffMutation.safeParse(await c.req.json().catch(() => null));
  if (!key.success || !change.success)
    return c.json({ error: 'Invalid staff change' }, 400);
  const result = await privilegedClient(c.env).rpc('staff_change', {
    actor: c.get('verifiedUserId'),
    target: key.data,
    new_role: change.data.action === 'change_role' ? change.data.role : '',
    action: change.data.action,
    request_id: c.get('requestId'),
  });
  return result.error
    ? c.json({ error: 'Staff change rejected' }, 403)
    : c.json({ ok: true });
});
