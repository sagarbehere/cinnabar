import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { mod } from './support/keys';
import { headingOf, row } from './support/rows';
import { screenTitle } from './support/landmarks';
import { openViewByKey } from './support/screens';

// [TREE-06] [VIEW-18] ADR 266: in Upcoming (grouped and sorted by do date), a task dragged into another day's group takes
// that day, on the group's heading or on a row of that group; its toast says the day, and Undo puts it back. The fixture's
// today is Sun 27 Sep 2026: "Service the water purifier" is on Wed 30 Sep, "Prepare tax return" on Mon 5 Oct.

/** Drags the row titled `title` by its title until the pointer is over `target`'s lower part, then lets go. */
async function dragOnto(
  page: Page,
  title: string,
  target: { boundingBox: () => Promise<{ y: number; height: number } | null> },
) {
  const box = (await row(page, title).locator('.title').boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 30, box.y + box.height / 2 - 12, { steps: 3 });
  const to = (await target.boundingBox())!;
  await page.mouse.move(box.x + 20, to.y + to.height / 2, { steps: 8 });
  await page.mouse.up();
}

test.describe('a drop into a date group', () => {
  test('[TREE-06] [VIEW-18] dragged onto another day’s heading, a task takes that day; its toast says so; Undo puts it back', async ({
    app: page,
  }) => {
    await openViewByKey(page, 3);
    await expect(screenTitle(page)).toHaveText('Upcoming');
    expect(await headingOf(page, 'Prepare tax return')).toBe('Mon 5 Oct');
    await dragOnto(page, 'Prepare tax return', page.locator('.heading', { hasText: 'Wed 30 Sep' }));
    await expect(page.getByText('Do date → Wed 30 Sep')).toBeVisible(); // the toast, with Undo
    await expect.poll(() => headingOf(page, 'Prepare tax return')).toBe('Wed 30 Sep');
    await page.keyboard.press(`${mod}+z`);
    await expect.poll(() => headingOf(page, 'Prepare tax return')).toBe('Mon 5 Oct');
  });

  test('[TREE-06] dragged onto a task of another day’s group, it takes that day and isn’t nested under that task', async ({
    app: page,
  }) => {
    await openViewByKey(page, 3);
    await expect(screenTitle(page)).toHaveText('Upcoming');
    await dragOnto(page, 'Prepare tax return', row(page, 'Service the water purifier'));
    await expect(page.getByText('Do date → Wed 30 Sep')).toBeVisible();
    await expect.poll(() => headingOf(page, 'Prepare tax return')).toBe('Wed 30 Sep');
    await expect(row(page, 'Prepare tax return')).toHaveAttribute('aria-level', '1'); // still a top-level task
  });
});
