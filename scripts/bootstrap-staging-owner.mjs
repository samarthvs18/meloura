import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';

const projectRef = 'emnutbzxelwmbqpbyfep';
const email = process.env.MELOURA_STAGING_OWNER_EMAIL?.trim().toLowerCase();
if (!email || !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(email))
  throw Error('Set MELOURA_STAGING_OWNER_EMAIL to the approved address.');

const dir = mkdtempSync(join(tmpdir(), 'meloura-staging-owner-'));
try {
  const file = join(dir, 'bootstrap.sql');
  writeFileSync(
    file,
    `do $bootstrap$
declare
  owner_id uuid;
begin
  perform pg_advisory_xact_lock(2491601);
  if exists (select 1 from public.staff_members where role = 'owner') then
    raise exception 'A staging owner already exists';
  end if;

  select id into strict owner_id from auth.users
  where lower(email) = '${email}' and email_confirmed_at is not null
    and coalesce(encrypted_password, '') <> '';

  insert into public.staff_members (user_id, role, active)
  values (owner_id, 'owner', true);

  insert into public.audit_logs (actor_type, action, entity_type, entity_id, reason, request_id)
  values ('system', 'staff_owner_bootstrapped', 'staff_member', owner_id,
    'Operator approved one-time staging bootstrap', gen_random_uuid()::text);
end;
$bootstrap$;
`,
    { mode: 0o600 },
  );
  try {
    execFileSync(
      'pnpm',
      [
        'exec',
        'supabase',
        'db',
        'query',
        '--remote=' + projectRef,
        '--file',
        file,
        '--yes',
      ],
      { stdio: 'ignore' },
    );
  } catch {
    throw Error(
      'The staging grant was not confirmed. Inspect owner count and audit state before retrying. The approved identity must have a confirmed email and a password, and no owner may already exist.',
    );
  }
  process.stdout.write(
    'Staging owner grant applied. Enroll TOTP before protected access.\n',
  );
} finally {
  rmSync(dir, { recursive: true, force: true });
}
