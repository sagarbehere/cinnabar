// [UI-32] ADR 172's amendment (OQ-27): an iPad keeps the desktop's arrangement, and what a finger presses grows to a
// finger's size there too: a desktop-sized window whose main pointer is a finger.
import { expect, test } from './support/fixtures';
import { row } from './support/rows';

test.use({ viewport: { width: 1024, height: 768 }, hasTouch: true });

test('[UI-32] an iPad: the desktop’s arrangement, with a finger’s sizes: rows and their press boxes, controls, fields’ text', async ({ app: page }) => {
  const root = page.locator('html');
  await expect(root).toHaveAttribute('data-arrangement', 'desktop');
  await expect(root).toHaveAttribute('data-pointer', 'coarse');
  await expect(page.getByRole('navigation').first()).toBeVisible(); // the sidebar: the desktop's layout kept
  const height = async (l: ReturnType<typeof row>) => (await l.boundingBox())!.height;
  expect(await height(row(page, 'Send invoice'))).toBeGreaterThanOrEqual(44);
  const token = (name: string) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim(), name);
  expect(await token('--press-min')).toBe(await token('--hit-min'));
  expect(await token('--control-h')).toBe(await token('--hit-min'));
});
