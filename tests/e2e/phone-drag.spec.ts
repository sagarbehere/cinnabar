import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { selectionBar, startSelecting } from './support/phone';
import { dropHint, toast } from './support/landmarks';
import { row } from './support/rows';
import { liftRow } from './support/touch';

// [UI-18] [UI-26] ADR 191: a finger drags a row on the phone: held, it lifts; moved, it drags as the mouse's drag does; let
// go without moving, its menu opens (`phone-menus.spec.ts`). The press's stages are `row-press.ts`'s and `long-press.ts`'s
// (their unit tests); the drop is the mouse's (`drag.spec.ts`): this proves the wiring, with a finger's pointer events.

const menu = (page: Page) => page.getByRole('menu', { name: 'Task actions' });
const indentPx = (page: Page) =>
  page.evaluate(() =>
    parseFloat(getComputedStyle(document.querySelector('[role=tree]')!).getPropertyValue('--indent')),
  );

test('@phone [UI-18] [UI-26] a finger held on a row lifts it; moved right, it drags with the drop line and the hint, and nests under the task above it; Undo puts it back', async ({
  app: page,
}) => {
  const task = row(page, 'Renew car insurance');
  const level = Number(await task.getAttribute('aria-level'));
  const press = await liftRow(task);
  const box = (await task.boundingBox())!; // once the press has brought it on screen
  await expect(page.locator('.slot.lifted')).toContainText('Renew car insurance');
  await press.moveTo({ x: box.x + 20 + 1.5 * (await indentPx(page)), y: box.y + box.height / 2 });
  await expect(page.locator('.slot.lifted')).toHaveCount(0); // the drag's marks take over
  await expect(page.locator('.slot.placeholder')).toContainText('Renew car insurance');
  await expect(page.locator('.drop-line')).toBeVisible();
  await expect(dropHint(page)).toContainText('Nest under');
  await expect(dropHint(page)).toContainText('Call electrician');
  await press.letGo();
  await expect(task).toHaveAttribute('aria-level', String(level + 1));
  await expect(menu(page)).toHaveCount(0); // a drag's lift opens no menu
  await toast(page).getByRole('button', { name: 'Undo' }).tap(); // one undo step
  await expect(task).toHaveAttribute('aria-level', String(level));
});

test('@phone [UI-18] near the right edge the ghost and the hint stay inside the screen', async ({ app: page }) => {
  const task = row(page, 'Renew car insurance');
  const press = await liftRow(task);
  const box = (await task.boundingBox())!;
  const width = page.viewportSize()!.width;
  await press.moveTo({ x: width - 10, y: box.y + box.height / 2 + 40 }); // over the list, at the screen's right edge
  await expect(dropHint(page)).toBeVisible();
  const inside = async (what: string) => {
    const r = (await page.locator(what).boundingBox())!;
    return r.x >= 0 && r.x + r.width <= width;
  };
  await expect.poll(() => inside('.ghost')).toBe(true);
  expect(await inside('.hint')).toBe(true);
  await press.letGo();
});

test('@phone [UI-19] off the list a finger’s drag offers no view: the hint says to drop on the list, and a drop there moves nothing', async ({
  app: page,
}) => {
  const task = row(page, 'Call electrician');
  const level = await task.getAttribute('aria-level');
  const press = await liftRow(task);
  await press.moveTo({ y: 5 }); // over the screen's top, outside the list
  await expect(dropHint(page)).toHaveText('Drop on the list to move the task');
  await press.letGo();
  await expect(page.locator('.ghost')).toHaveCount(0);
  await expect(task).toHaveAttribute('aria-level', level!);
  await expect(menu(page)).toHaveCount(0);
});

test('@phone [UI-85] in the selection mode a row lifted and let go is selected as a tap does, with no menu', async ({
  app: page,
}) => {
  await startSelecting(page);
  const press = await liftRow(row(page, 'Send invoice'));
  await press.letGo();
  await expect(selectionBar(page).getByText(/selected$/)).toHaveText('1 task selected');
  await expect(menu(page)).toHaveCount(0);
});
