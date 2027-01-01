import { test, expect } from './coverage-fixture';
import {
  syntheticStaff,
  testCode,
} from '../../apps/api/test-support/local-staff';
test('staff deep link gates real login, TOTP and sign-out', async ({
  page,
}) => {
  const staff = await syntheticStaff('owner');
  try {
    await page.goto('http://localhost:5173/products');
    await expect(
      page.getByRole('heading', { name: 'Staff sign in' }),
    ).toBeVisible();
    if (process.env.M25_CAPTURE)
      await page.screenshot({ path: 'docs/security/screens/staff-login.png' });
    await page.getByLabel('Email').fill(staff.email);
    await page.getByLabel('Password', { exact: true }).fill(staff.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Set up authenticator' }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Start enrollment' }).click();
    await page.getByRole('button', { name: 'Show manual setup key' }).click();
    const code = testCode(await page.locator('.auth-shell code').innerText());
    await page.getByRole('button', { name: 'Hide manual setup key' }).click();
    await page.getByLabel('Authenticator code').fill(code);
    await page.getByRole('button', { name: 'Verify code' }).click();
    await expect(
      page.getByRole('heading', { name: 'Products', exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Products', exact: true }),
    ).toBeVisible();
    await page.goto('http://localhost:5173/staff');
    await expect(
      page.getByRole('heading', { name: 'Members', exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole('button', { name: 'Send invitation' }),
    ).toBeVisible();
    if (process.env.M25_CAPTURE)
      await page.screenshot({
        path: 'docs/security/screens/staff-directory.png',
        mask: [page.locator('main article')],
      });
    await page.goto('http://localhost:5173/dashboard');
    await expect(
      page.getByRole('heading', { name: 'Overview', exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole('heading', { name: 'Overview', exact: true }),
    ).toBeVisible();
    await Promise.all([
      page.waitForURL('**/login'),
      page.getByRole('button', { name: 'Sign out' }).click(),
    ]);
    await expect(
      page.getByRole('heading', { name: 'Staff sign in' }),
    ).toBeVisible();
    await page.goto('http://localhost:5173/dashboard');
    await expect(
      page.getByRole('heading', { name: 'Staff sign in' }),
    ).toBeVisible();
  } finally {
    await staff.cleanup();
  }
});
