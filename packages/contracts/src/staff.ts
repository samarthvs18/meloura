import { z } from 'zod';
export const staffRole = z.enum(['owner', 'manager', 'fulfilment']);
export const delegatedRole = z.enum(['manager', 'fulfilment']);
export const invitationInput = z.strictObject({
  email: z.email().max(254),
  role: delegatedRole,
});
export const staffMutation = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('change_role'), role: delegatedRole }),
  z.strictObject({ action: z.literal('revoke') }),
]);
export const staffSession = z.strictObject({
  stage: z.enum(['denied', 'enroll', 'verify', 'accept', 'authorized']),
  role: staffRole.nullable(),
  finance: z.boolean(),
  refund: z.boolean(),
});
export const staffDirectory = z.strictObject({
  members: z.array(
    z.object({ user_id: z.uuid(), role: staffRole, active: z.boolean() }),
  ),
  invitations: z.array(
    z.object({
      id: z.uuid(),
      email: z.string(),
      role: delegatedRole,
      status: z.string(),
      expires_at: z.string(),
    }),
  ),
});
export const staffResult = z.object({ ok: z.literal(true) });
