import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { privilegedClient } from '../src/privileged-database';
import { requestClient } from '../src/database';
export function localAuth() {
  const s = JSON.parse(
    execFileSync('pnpm', ['exec', 'supabase', 'status', '-o', 'json'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }),
  );
  const endpoint = new URL(s.API_URL),
    mail = new URL(s.MAILPIT_URL);
  if (
    !['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(mail.hostname)
  )
    throw Error('Local services required');
  const env = {
    APP_ENV: 'development',
    ALLOWED_ORIGINS: 'http://localhost:5173',
    SUPABASE_URL: endpoint.origin,
    SUPABASE_SECRET_KEY: s.SECRET_KEY,
    SUPABASE_PUBLISHABLE_KEY: s.PUBLISHABLE_KEY,
  };
  return { env, mail: mail.origin, db: privilegedClient(env) };
}
// RFC 6238 test authenticator only. Supabase owns production enrollment and verification.
export function testCode(secret: string) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let buffer = 0,
    bits = 0;
  const bytes: number[] = [];
  for (const char of secret.toUpperCase().replace(/=+$/, '')) {
    buffer = (buffer << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((buffer >> bits) & 255);
    }
  }
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const mac = createHmac('sha1', Buffer.from(bytes)).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(
    6,
    '0',
  );
}
export async function syntheticStaff(
  role: 'owner' | 'manager' | 'fulfilment' | null,
  active = true,
) {
  const { db, env } = localAuth(),
    email = 'm25-' + randomUUID() + '@example.test',
    password = randomUUID() + randomUUID();
  const created = await db.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (!created.data.user) throw Error('Synthetic user setup failed');
  const id = created.data.user.id;
  const cleanup = async () => {
    const result = await db.auth.admin.deleteUser(id);
    if (result.error) throw Error('Synthetic user cleanup failed');
  };
  try {
    if (role) {
      const membership = await db
        .from('staff_members')
        .insert({ user_id: id, role, active });
      if (membership.error) throw Error('Synthetic membership setup failed');
    }
    return { id, email, password, cleanup, db, env };
  } catch (e) {
    await cleanup();
    throw e;
  }
}
export async function elevate(
  env: ReturnType<typeof localAuth>['env'],
  email: string,
  password: string,
) {
  const auth = requestClient(env).auth;
  const login = await auth.signInWithPassword({ email, password });
  if (!login.data.session)
    throw Error(
      'Synthetic login failed (HTTP ' +
        (login.error?.status ?? 'unknown') +
        ')',
    );
  const factor = await auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'Meloura test',
  });
  if (factor.error) throw Error('Synthetic MFA enrollment failed');
  const verified = await auth.mfa.challengeAndVerify({
    factorId: factor.data.id,
    code: testCode(factor.data.totp.secret),
  });
  if (verified.error) throw Error('Synthetic MFA verification failed');
  const session = (await auth.getSession()).data.session;
  if (!session) throw Error('Synthetic elevated session unavailable');
  return {
    auth,
    session,
    first: login.data.session,
    secret: factor.data.totp.secret,
    factorId: factor.data.id,
  };
}
