import { expect, it } from 'vitest';
import { validateBindings } from '../../apps/api/src/env';
import { validatePublicEnv } from '../../packages/config/public-env';
const env = { ALLOWED_ORIGINS: 'http://localhost:3000,http://localhost:5173' };
it('allows database-free mocks and rejects hosted dev database and external providers', () => {
  expect(validateBindings(env)).toEqual([]);
  expect(
    validateBindings({
      ...env,
      APP_ENV: 'test',
      SUPABASE_URL: 'https://example.supabase.co',
      PAYMENT_MODE: 'live',
    }),
  ).toEqual(['PAYMENT_MODE', 'SUPABASE_URL']);
  expect(
    validateBindings({
      ...env,
      APP_ENV: 'staging',
      SUPABASE_URL: 'http://localhost:54321',
    }),
  ).toEqual(['SUPABASE_URL']);
});
it('rejects a privileged browser key and redacts the offending value', () => {
  expect(() =>
    validatePublicEnv(
      { VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_SYNTHETIC' },
      true,
    ),
  ).toThrow(/^Invalid public configuration: VITE_SUPABASE_PUBLISHABLE_KEY$/);
  expect(() =>
    validatePublicEnv(
      { VITE_SUPABASE_URL: 'https://example.supabase.co' },
      true,
    ),
  ).toThrow(/VITE_SUPABASE_URL/);
});
