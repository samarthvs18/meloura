import { describe, expect, it } from 'vitest';
import app from '../../apps/api/src/index';
import { staffEnvironment } from '../../apps/api/src/staff-environment';

const staging = {
  APP_ENV: 'staging',
  ALLOWED_ORIGINS: 'https://admin.example.test',
  STAGING_API_ORIGIN: 'https://api.example.test',
  STAGING_ADMIN_ORIGIN: 'https://admin.example.test',
  STAGING_STAFF_EMAILS: ' Approved@example.test ',
  SUPABASE_URL: 'https://emnutbzxelwmbqpbyfep.supabase.co',
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fixture',
  SUPABASE_SECRET_KEY: 'sb_secret_fixture',
};

describe('staff and media environment boundary', () => {
  it('requires an exact staging API origin and separately approved recipient', () => {
    const access = staffEnvironment(staging, staging.STAGING_API_ORIGIN);
    expect(access?.adminOrigin).toBe(staging.STAGING_ADMIN_ORIGIN);
    expect(access?.allowsInvitation('approved@example.test')).toBe(true);
    expect(access?.allowsInvitation('another@example.test')).toBe(false);
    expect(staffEnvironment(staging, 'https://wrong.example.test')).toBeNull();
  });

  it('rejects incomplete staging, local fallback and production', () => {
    for (const patch of [
      { ALLOWED_ORIGINS: 'https://wrong.example.test' },
      { SUPABASE_URL: 'http://127.0.0.1:54321' },
      { SUPABASE_SECRET_KEY: undefined },
      { APP_ENV: 'production' },
    ]) {
      expect(
        staffEnvironment({ ...staging, ...patch }, staging.STAGING_API_ORIGIN),
      ).toBeNull();
    }
  });

  it('preserves local synthetic invitations and disallows hosted fallback', () => {
    const local = {
      ...staging,
      APP_ENV: 'development',
      SUPABASE_URL: 'http://127.0.0.1:54321',
    };
    const access = staffEnvironment(local, 'http://127.0.0.1:8787');
    expect(access?.allowsInvitation('staff@example.test')).toBe(true);
    expect(access?.allowsInvitation('staff@example.com')).toBe(false);
    expect(staffEnvironment(local, staging.STAGING_API_ORIGIN)).toBeNull();
  });
});

it('mounts guarded staging routes only on the configured origin', async () => {
  const expected = 'https://api.example.test/v1';
  const unexpected = 'https://wrong.example.test/v1';
  for (const path of ['/staff/session', '/media/manage/products']) {
    expect((await app.request(expected + path, {}, staging)).status).toBe(401);
    expect((await app.request(unexpected + path, {}, staging)).status).toBe(
      404,
    );
  }
});

it('isolates the local staging runtime from local development and prevents invitations', () => {
  const localStaging = {
    ...staging,
    APP_ENV: 'staging-local',
    STAGING_API_ORIGIN: 'http://localhost:8788',
    STAGING_ADMIN_ORIGIN: 'http://localhost:5174',
    ALLOWED_ORIGINS: 'http://localhost:5174',
    SUPABASE_URL: 'https://emnutbzxelwmbqpbyfep.supabase.co',
  };
  const result = staffEnvironment(localStaging, 'http://localhost:8788');
  expect(result?.adminOrigin).toBe('http://localhost:5174');
  expect(result?.allowsInvitation('approved@example.test')).toBe(false);
  expect(staffEnvironment(localStaging, 'http://localhost:8787')).toBeNull();
  expect(
    staffEnvironment(
      { ...localStaging, SUPABASE_URL: 'https://wrong.supabase.co' },
      'http://localhost:8788',
    ),
  ).toBeNull();
});
