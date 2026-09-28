import type { Page } from '@playwright/test';
import { expect, row, test } from './support';

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

/** The header's title block and its pill/options never overlap, and nothing leaves the header. */
async function expectTidyHeader(page: Page, name: string) {
  const header = page.locator('header.header');
  const [titles, subtitle, actions, box] = await Promise.all([
    header.locator('.titles').boundingBox(), header.locator('.subtitle').boundingBox(), header.locator('.actions').boundingBox(), header.boundingBox(),
  ]);
  if (!titles || !subtitle || !actions || !box) throw new Error('header parts missing');
  expect(subtitle.height, `${name}: the subtitle stays on one line`).toBeLessThan(24);
  const overlap = titles.x < actions.x + actions.width && actions.x < titles.x + titles.width
    && titles.y < actions.y + actions.height && actions.y < titles.y + titles.height;
  expect(overlap, `${name}: the filter pill doesn't overlap the title`).toBe(false);
  expect(actions.x + actions.width, `${name}: nothing sticks out of the header`).toBeLessThanOrEqual(box.x + box.width + 0.5);
}

test.describe('view header', () => {
  test('[UI-04] in a narrow window the filter pill wraps under the title instead of overlapping it', async ({ app: page }) => {
    await page.setViewportSize({ width: 1000, height: 720 });
    await row(page, 'Call electrician about the inverter').dblclick(); // the detail pane narrows the list
    await expect(page.getByLabel('Task details')).toBeVisible();
    await expectTidyHeader(page, 'Today with the pane open');

    await page.setViewportSize({ width: 720, height: 720 });
    for (const [key, name] of [['1', 'Inbox'], ['2', 'Today'], ['3', 'Upcoming'], ['4', 'This week'], ['5', 'Anytime'], ['8', 'All tasks']] as const) {
      await page.keyboard.press(`${mod}+${key}`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await expectTidyHeader(page, name);
    }
  });
});
