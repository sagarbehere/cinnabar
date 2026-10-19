import { cspFor } from '../../scripts/lib/csp';
import { APP, expect, test } from './support/fixtures';

// [SYNC-22] The page comes with the web build's policy: the built preview's on a slow machine, the development
// server's elsewhere. The fixture fails any test whose page the policy refused something on.
test('[SYNC-22] the app is served under the web build’s Content-Security-Policy', async ({ page }) => {
  const response = await page.goto(APP);
  const expected = process.env.E2E_SLOW_MACHINE ? cspFor('web') : cspFor('dev');
  expect(response?.headers()['content-security-policy']).toBe(expected);
  expect(response?.headers()['x-content-type-options']).toBe('nosniff');
  await expect(page.getByRole('treeitem').first()).toBeVisible();
});
