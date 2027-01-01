import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type FormEvent,
} from 'react';
import { apiClient } from '@meloura/api-client';
import { staffSession, staffDirectory, staffResult } from '@meloura/contracts';
import { adminBrowserClient } from './supabase';
import type { Role } from './repository';

type Access = ReturnType<typeof staffSession.parse>;
const home = () => location.replace('/');
const callbacks = ['/accept-invite', '/reset-password', '/auth/callback'];
const auth = () => adminBrowserClient().auth;
function client(token?: string) {
  return apiClient(
    import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8787',
    {
      token: async () =>
        token ?? (await auth().getSession()).data.session?.access_token,
    },
  );
}
const permissionError =
  'The request could not be completed. Check your details or try again shortly.';
function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main data-theme="admin" className="auth-shell">
      <a href="/" className="wordmark">
        MÉLOURA
      </a>
      <h1>{title}</h1>
      {children}
    </main>
  );
}
function Password({
  name = 'password',
  label = 'Password',
  fresh = false,
}: {
  name?: string;
  label?: string;
  fresh?: boolean;
}) {
  const [visible, show] = useState(false);
  return (
    <>
      <label>
        {label}
        <input
          required
          name={name}
          type={visible ? 'text' : 'password'}
          minLength={fresh ? 12 : undefined}
          autoComplete={fresh ? 'new-password' : 'current-password'}
        />
      </label>
      <button
        type="button"
        aria-pressed={visible}
        onClick={() => show(!visible)}
      >
        {visible ? 'Hide' : 'Show'} {label.toLowerCase()}
      </button>
    </>
  );
}
function AuthForm({
  children,
  label,
  submit,
}: {
  children: ReactNode;
  label: string;
  submit: (data: FormData) => Promise<void>;
}) {
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (lock.current) return;
    const data = new FormData(e.currentTarget);
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await submit(data);
    } catch {
      setMessage(permissionError);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send}>
      <fieldset disabled={busy}>
        {children}
        <button className="primary" type="submit">
          {busy ? 'Please wait…' : label}
        </button>
      </fieldset>
      {message && <p role="alert">{message}</p>}
    </form>
  );
}
type Factor = { id: string; secret: string; qr: string };
function Mfa({ enroll, complete }: { enroll: boolean; complete: () => void }) {
  const [showKey, setShowKey] = useState(false);
  const [factor, setFactor] = useState<Factor | null>(null),
    [message, setMessage] = useState('');
  async function start() {
    const existing = await auth().mfa.listFactors();
    if (existing.error) throw existing.error;
    for (const f of existing.data.all.filter(
      (f) => f.factor_type === 'totp' && f.status === 'unverified',
    )) {
      const removed = await auth().mfa.unenroll({ factorId: f.id });
      if (removed.error) throw removed.error;
    }
    const result = await auth().mfa.enroll({
      factorType: 'totp',
      issuer: 'MÉLOURA',
    });
    if (result.error) throw result.error;
    setFactor({
      id: result.data.id,
      secret: result.data.totp.secret,
      qr: result.data.totp.qr_code,
    });
  }
  return (
    <Shell title={enroll ? 'Set up authenticator' : 'Verify authenticator'}>
      {enroll && !factor ? (
        <AuthForm label="Start enrollment" submit={start}>
          <p>Use a TOTP authenticator app.</p>
        </AuthForm>
      ) : (
        <>
          {factor && (
            <>
              <img
                className="auth-qr"
                alt="Authenticator setup QR code"
                src={factor.qr}
              />
              <button
                aria-expanded={showKey}
                onClick={() => setShowKey(!showKey)}
              >
                {showKey ? 'Hide' : 'Show'} manual setup key
              </button>
              {showKey && <code>{factor.secret}</code>}
            </>
          )}
          <AuthForm
            label="Verify code"
            submit={async (data) => {
              let factorId = factor?.id;
              if (!factorId) {
                const list = await auth().mfa.listFactors();
                factorId = list.data?.totp.find(
                  (f) => f.status === 'verified',
                )?.id;
              }
              if (!factorId) throw Error();
              const result = await auth().mfa.challengeAndVerify({
                factorId,
                code: String(data.get('code')),
              });
              if (result.error) throw result.error;
              setFactor(null);
              complete();
            }}
          >
            <label>
              Authenticator code
              <input
                name="code"
                required
                pattern="[0-9]{6}"
                inputMode="numeric"
                autoComplete="one-time-code"
              />
            </label>
          </AuthForm>
          {factor && (
            <button
              onClick={async () => {
                const r = await auth().mfa.unenroll({ factorId: factor.id });
                if (r.error) setMessage(permissionError);
                else setFactor(null);
              }}
            >
              Cancel enrollment
            </button>
          )}
        </>
      )}
      {message && <p role="alert">{message}</p>}
      <SignOut />
    </Shell>
  );
}
export function SignOut() {
  return (
    <button
      onClick={async () => {
        await auth().signOut({ scope: 'local' });
        location.replace('/login');
      }}
    >
      Sign out
    </button>
  );
}
export function AuthGate({
  children,
}: {
  children: (role: Role, access: Access, identity: string) => ReactNode;
}) {
  const [access, setAccess] = useState<Access | null>(null),
    [state, setState] = useState<'loading' | 'signed-out' | 'ready' | 'error'>(
      'loading',
    ),
    [link, setLink] = useState<'password' | 'mfa' | 'bad' | 'none'>('none'),
    [sent, setSent] = useState(false);
  const identity = useRef('');
  const [authorizedIdentity, setAuthorizedIdentity] = useState('');
  const path = location.pathname;
  const callback = callbacks.includes(path);
  const refresh = useRef<() => void>(() => {});
  useEffect(() => {
    let live = true,
      sequence = 0;
    let stop: () => void = () => {};
    async function reload() {
      const revision = ++sequence;
      try {
        const session = (await auth().getSession()).data.session;
        if (!live || revision !== sequence) return;
        if (!session) {
          identity.current = '';
          setAuthorizedIdentity('');
          setAccess(null);
          setState('signed-out');
          return;
        }
        const userId = session.user.id;
        if (identity.current !== userId) {
          identity.current = userId;
          setAuthorizedIdentity('');
          setAccess(null);
          setState('loading');
        }
        const next = await client(session.access_token).request(
          '/v1/staff/session',
          staffSession,
        );
        if (live && revision === sequence) {
          setAccess(next);
          setAuthorizedIdentity(userId);
          setState('ready');
        }
      } catch {
        if (live && revision === sequence) {
          setAccess(null);
          setState('error');
        }
      }
    }
    refresh.current = () => void reload();
    async function init() {
      try {
        if (callback) {
          const fragment = new URLSearchParams(location.hash.slice(1));
          history.replaceState(null, '', path);
          const token = fragment.get('access_token'),
            renew = fragment.get('refresh_token'),
            type = fragment.get('type');
          const expected = path === '/accept-invite' ? 'invite' : 'recovery';
          if (!token || !renew || type !== expected) {
            if (live) setLink('bad');
            return;
          }
          const attempt = await auth().setSession({
            access_token: token,
            refresh_token: renew,
          });
          if (attempt.error) {
            if (live) setLink('bad');
            return;
          }
          const assurance = await auth().mfa.getAuthenticatorAssuranceLevel();
          if (live)
            setLink(
              assurance.error
                ? 'bad'
                : assurance.data.nextLevel === 'aal2' &&
                    assurance.data.currentLevel !== 'aal2'
                  ? 'mfa'
                  : 'password',
            );
          return;
        }
        const subscription = auth().onAuthStateChange(() => {
          if (live)
            setTimeout(() => {
              if (live) void reload();
            }, 0);
        });
        stop = () => subscription.data.subscription.unsubscribe();
        await reload();
      } catch {
        if (live) setState('error');
      }
    }
    void init();
    const poll = window.setInterval(() => {
      if (!callback) void reload();
    }, 15000);
    const focus = () => {
      if (!callback) void reload();
    };
    window.addEventListener('focus', focus);
    return () => {
      live = false;
      stop();
      clearInterval(poll);
      window.removeEventListener('focus', focus);
    };
  }, [callback, path]);
  if (callback && link === 'mfa')
    return <Mfa enroll={false} complete={() => setLink('password')} />;
  if (callback)
    return (
      <Shell
        title={
          path === '/accept-invite' ? 'Accept invitation' : 'Reset password'
        }
      >
        {link === 'bad' ? (
          <p role="alert">
            The link is invalid or expired. Request a new link.
          </p>
        ) : link === 'password' ? (
          <AuthForm
            label="Set password"
            submit={async (d) => {
              const password = String(d.get('password'));
              if (password !== d.get('confirm')) throw Error();
              const updated = await auth().updateUser({ password });
              if (updated.error) throw updated.error;
              await auth().signOut({ scope: 'local' });
              location.replace('/login');
            }}
          >
            <Password fresh />
            <Password label="Confirm password" name="confirm" fresh />
          </AuthForm>
        ) : state === 'error' ? (
          <p role="alert">{permissionError}</p>
        ) : (
          <p role="status">Checking link…</p>
        )}
        <a href="/login">Back to sign in</a>
      </Shell>
    );
  if (path === '/forgot-password')
    return (
      <Shell title="Password recovery">
        {sent ? (
          <p role="status">
            If the account is eligible, a recovery email will be sent.
          </p>
        ) : (
          <AuthForm
            label="Send recovery link"
            submit={async (d) => {
              await auth().resetPasswordForEmail(String(d.get('email')), {
                redirectTo: location.origin + '/reset-password',
              });
              setSent(true);
            }}
          >
            <label>
              Email
              <input name="email" type="email" required autoComplete="email" />
            </label>
          </AuthForm>
        )}
        <a href="/login">Back to sign in</a>
      </Shell>
    );
  if (state === 'loading')
    return (
      <Shell title="Staff workspace">
        <p role="status">Checking your session…</p>
      </Shell>
    );
  if (state === 'signed-out')
    return (
      <Shell title="Staff sign in">
        <AuthForm
          label="Sign in"
          submit={async (d) => {
            const result = await auth().signInWithPassword({
              email: String(d.get('email')),
              password: String(d.get('password')),
            });
            if (result.error) throw result.error;
            refresh.current();
          }}
        >
          <label>
            Email
            <input name="email" type="email" required autoComplete="username" />
          </label>
          <Password />
        </AuthForm>
        <a href="/forgot-password">Forgot password?</a>
      </Shell>
    );
  if (state === 'error' || !access || access.stage === 'denied')
    return (
      <Shell title="Access unavailable">
        <p role="alert">
          {state === 'error'
            ? 'We could not verify your session. Retry when the service is available.'
            : 'An active staff membership is required. Try again or contact an owner.'}
        </p>
        <button onClick={() => refresh.current()}>Retry</button>
        <SignOut />
      </Shell>
    );
  if (access.stage === 'enroll' || access.stage === 'verify')
    return (
      <Mfa
        key={access.stage}
        enroll={access.stage === 'enroll'}
        complete={() => refresh.current()}
      />
    );
  if (access.stage === 'accept')
    return (
      <Shell title="Activate staff access">
        <AuthForm
          label="Activate access"
          submit={async () => {
            await client().request('/v1/staff/accept', staffResult, {
              method: 'POST',
            });
            refresh.current();
          }}
        >
          <p>
            Activate this invitation after password sign-in and authenticator
            verification.
          </p>
        </AuthForm>
        <SignOut />
      </Shell>
    );
  if (path === '/login' || path === '/mfa/setup' || path === '/mfa/verify') {
    home();
    return null;
  }
  if (path === '/account/security') return <AccountSecurity />;
  return access.role && authorizedIdentity
    ? children(access.role, access, authorizedIdentity)
    : null;
}
function AccountSecurity() {
  const [factors, setFactors] = useState<
      { id: string; friendly_name?: string }[]
    >([]),
    [loaded, setLoaded] = useState(false);
  useEffect(() => {
    void auth()
      .mfa.listFactors()
      .then((r) => {
        setFactors(r.data?.totp ?? []);
        setLoaded(true);
      });
  }, []);
  return (
    <Shell title="Account security">
      <p>
        {loaded
          ? factors.length + ' verified authenticator factor(s).'
          : 'Loading factors…'}
      </p>
      <p>
        To prevent lockout, factor replacement and removal require an approved
        recovery procedure.
      </p>
      <a href="/forgot-password">Request a password recovery link</a> ·{' '}
      <a href="/">Workspace</a>
      <SignOut />
    </Shell>
  );
}
export function StaffDirectory() {
  const [data, setData] = useState<ReturnType<
      typeof staffDirectory.parse
    > | null>(null),
    [error, setError] = useState(''),
    [search, setSearch] = useState(''),
    [filter, setFilter] = useState(''),
    [status, setStatus] = useState(''),
    [message, setMessage] = useState('');
  async function load() {
    try {
      setData(await client().request('/v1/staff/directory', staffDirectory));
      setError('');
    } catch {
      setError(permissionError);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  async function run(path: string, method: string, body?: unknown) {
    setMessage('');
    await client().request(path, staffResult, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    setMessage('Staff action saved.');
    await load();
  }
  return (
    <section>
      <p>Send invitations only to addresses approved for this environment.</p>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p role="status">Loading staff…</p>}
      <AuthForm
        label="Send invitation"
        submit={(d) =>
          run('/v1/staff/invitations', 'POST', {
            email: d.get('email'),
            role: d.get('role'),
          })
        }
      >
        <label>
          Staff email
          <input name="email" type="email" required />
        </label>
        <label>
          Initial role
          <select name="role">
            <option value="manager">Manager</option>
            <option value="fulfilment">Fulfilment</option>
          </select>
        </label>
      </AuthForm>
      <p role="status">{message}</p>
      <label>
        Search by staff ID or invitation email
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value.toLowerCase())}
        />
      </label>
      <label>
        Role
        <select value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">All</option>
          {['owner', 'manager', 'fulfilment'].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <label>
        Status
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option>
          {[
            'active',
            'revoked',
            'pending',
            'failed',
            'accepted',
            'cancelled',
            'expired',
          ].map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      </label>
      <h2>Members</h2>
      {data?.members
        .filter(
          (m) =>
            m.user_id.includes(search) &&
            (!filter || m.role === filter) &&
            (!status || status === (m.active ? 'active' : 'revoked')),
        )
        .map((m) => (
          <article key={m.user_id}>
            <p>
              {m.user_id} · {m.role} · {m.active ? 'active' : 'revoked'}
            </p>
            {m.active && m.role !== 'owner' && (
              <AuthForm
                label="Apply staff change"
                submit={async (d) => {
                  if (!confirm('Apply this access change?')) return;
                  const choice = d.get('change');
                  await run(
                    '/v1/staff/members/' + m.user_id,
                    'PATCH',
                    choice === 'revoke'
                      ? { action: 'revoke' }
                      : { action: 'change_role', role: choice },
                  );
                }}
              >
                <label>
                  Change access
                  <select name="change" defaultValue={m.role}>
                    <option value="manager">Manager</option>
                    <option value="fulfilment">Fulfilment</option>
                    <option value="revoke">Revoke</option>
                  </select>
                </label>
              </AuthForm>
            )}
          </article>
        ))}
      <h2>Invitations</h2>
      {data?.invitations
        .filter(
          (i) => i.email.includes(search) && (!filter || i.role === filter),
        )
        .map((i) => {
          const label =
            i.status === 'pending' && Date.parse(i.expires_at) < Date.now()
              ? 'expired'
              : i.status;
          return (
            (!status || status === label) && (
              <article key={i.id}>
                <p>
                  {i.email} · {i.role} · {label}
                </p>
                {['pending', 'failed', 'sending'].includes(i.status) && (
                  <AuthForm
                    label="Apply invitation change"
                    submit={async (d) => {
                      if (!confirm('Apply this invitation change?')) return;
                      await run(
                        '/v1/staff/invitations/' + i.id + '/' + d.get('change'),
                        'POST',
                      );
                    }}
                  >
                    <label>
                      Invitation action
                      <select name="change">
                        <option value="cancel">Cancel</option>
                        {i.status !== 'sending' && (
                          <option value="resend">Resend</option>
                        )}
                      </select>
                    </label>
                  </AuthForm>
                )}
              </article>
            )
          );
        })}
    </section>
  );
}
