import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { screenTitle } from './support/landmarks';

/** The header's title block and its pill/options never overlap, and nothing leaves the header. */
async function expectTidyHeader(page: Page, name: string) {
  const header = page.locator('header.header');
  const [titles, subtitle, actions, box] = await Promise.all([
    header.locator('.titles').boundingBox(),
    header.locator('.subtitle').boundingBox(),
    header.locator('.actions').boundingBox(),
    header.boundingBox(),
  ]);
  if (!titles || !subtitle || !actions || !box) throw new Error('header parts missing');
  const fontSize = await header.locator('.subtitle').evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  expect(subtitle.height, `${name}: the subtitle stays on one line`).toBeLessThan(fontSize * 2); // two lines are at least twice its size, at any text size ([UI-94])
  const overlap =
    titles.x < actions.x + actions.width &&
    actions.x < titles.x + titles.width &&
    titles.y < actions.y + actions.height &&
    actions.y < titles.y + titles.height;
  expect(overlap, `${name}: the filter pill doesn't overlap the title`).toBe(false);
  expect(actions.x + actions.width, `${name}: nothing sticks out of the header`).toBeLessThanOrEqual(
    box.x + box.width + 0.5,
  );
}

test.describe('view header', () => {
  test('[UI-04] in a narrow window the filter pill wraps under the title instead of overlapping it', async ({
    app: page,
  }) => {
    await page.setViewportSize({ width: 1100, height: 720 });
    await row(page, 'Call electrician about the inverter').dblclick(); // the detail pane narrows the list to 444px, the sidebar kept ([UI-05])
    await expect(taskPane(page)).toBeVisible();
    await expectTidyHeader(page, 'Today with the pane open');

    await page.setViewportSize({ width: 720, height: 720 });
    for (const [key, name] of [
      ['1', 'Inbox'],
      ['2', 'Today'],
      ['3', 'Upcoming'],
      ['4', 'Anytime'],
      ['7', 'All tasks'],
    ] as const) {
      await page.keyboard.press(`${mod}+${key}`);
      await expect(screenTitle(page)).toHaveText(name);
      await expectTidyHeader(page, name);
    }
  });
});
