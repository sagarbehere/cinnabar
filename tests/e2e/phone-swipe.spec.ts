import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { selectionBar, startSelecting } from './support/phone';
import { pastClickGuard, pastCompleteLinger, pastCountdown } from './support/timing';
import { toast } from './support/landmarks';
import { row, taskPane as details } from './support/rows';
import { TOAST_PHONE_MS } from '../../packages/ui/src/logic/timing';

// [UI-26] ADR 173 decision 3: a swipe on a row. Its distances are `swipe.ts`'s (`swipe.test.ts`): this proves the wiring.

/** A press dragged across a row by `share` of its width (negative: to the left), as a finger does. */
async function swipe(page: Page, target: Locator, share: number) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center' })); // clear of the toast and the + at the bottom
  const box = await target.boundingBox();
  if (!box) throw new Error('no row drawn');
  const y = box.y + box.height / 2;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (let step = 1; step <= 8; step++) await page.mouse.move(x + (box.width * share * step) / 8, y);
  await page.mouse.up();
}

test('@phone [UI-26] a swipe right completes the row’s task with its toast; left opens Move to… for it; a short one springs back and opens nothing', async ({
  app: page,
}) => {
  await swipe(page, row(page, 'Call electrician'), 0.25);
  await expect(details(page)).toBeHidden(); // its lift is no tap
  await expect(page.getByRole('dialog')).toBeHidden();
  await swipe(page, row(page, 'Call electrician').getByRole('checkbox'), 0.35); // a share of the checkbox's width: across, but still on it: its click is no press either (review F3 of 8930167)
  await expect(row(page, 'Call electrician').getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
  await expect(toast(page)).toBeEmpty();
  await swipe(page, row(page, 'Call electrician'), 0.45);
  await expect(toast(page)).toContainText('Completed “Call electrician about the…”');
  // the completed row stays a moment, then leaves ([CMD-33], ADR 192): the rows below it move up, and a swipe measured
  // before that moved ends on another row (the full run's FLAKY of 2435d44)
  await expect(row(page, 'Call electrician')).toHaveCount(0, { timeout: pastCompleteLinger() });
  await expect(toast(page)).toBeEmpty({ timeout: pastCountdown(TOAST_PHONE_MS) }); // the list's last row is under the toast, which stands above the + ([UI-88])
  await page.waitForTimeout(pastClickGuard()); // [CMD-33] ADR 242: a swipe right after the rows moved is ignored
  await swipe(page, row(page, 'Send invoice'), -0.45);
  await expect(page.getByRole('dialog', { name: /Move/ })).toBeVisible();
  await expect(details(page)).toBeHidden();
});

test('@phone [UI-26] [UI-85] in the selection mode a swipe does nothing: no command, and the selection as it was', async ({
  app: page,
}) => {
  await startSelecting(page);
  await row(page, 'Send invoice').tap();
  await swipe(page, row(page, 'Call electrician'), 0.45);
  await swipe(page, row(page, 'Send invoice'), -0.45);
  await expect(selectionBar(page).getByText(/selected$/)).toHaveText('1 task selected');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(toast(page)).toBeEmpty();
});
