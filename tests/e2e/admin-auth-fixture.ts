import { test as base } from './coverage-fixture';
import {
  elevate,
  syntheticStaff,
} from '../../apps/api/test-support/local-staff';
export const test = base.extend<{
  signIn: (role?: 'owner' | 'manager' | 'fulfilment') => Promise<void>;
}>({
  signIn: async ({ page }, use) => {
    const cleanups: (() => Promise<void>)[] = [];
    try {
      await use(async (role = 'owner') => {
        const staff = await syntheticStaff(role);
        cleanups.push(staff.cleanup);
        const { session } = await elevate(
          staff.env,
          staff.email,
          staff.password,
        );
        if (!page.url().startsWith('http://localhost:5173/'))
          await page.goto('http://localhost:5173/login');
        await page.evaluate(
          (value) =>
            localStorage.setItem('meloura-admin-auth', JSON.stringify(value)),
          session,
        );
      });
    } finally {
      for (const cleanup of cleanups.reverse()) await cleanup();
    }
  },
});
