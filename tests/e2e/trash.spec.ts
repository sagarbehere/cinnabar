import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { enterTasks } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row } from './support/rows';
import { shownKeys } from './support/shown-keys';
import { screenTitle, sidebar, toast, trash } from './support/landmarks';
import { longPress } from './support/touch';

const k = (keys: string) => shownKeys(keys);
const trashIcon = (page: Page) => sidebar(page).getByRole('button', { name: /^Trash/ });
const trashRow = (page: Page, title: string) => trash(page).getByRole('option').filter({ hasText: title });

async function deleteTask(page: Page, title: string) {
  await row(page, title).click();
  await page.keyboard.press('Backspace');
  await expect(row(page, title)).toHaveCount(0);
}

test.describe('trash', () => {
  test('[UI-62] [UI-63] [TREE-13] a deleted branch shows in the Trash once, with its subtasks and when; the badge counts it', async ({
    app: page,
  }) => {
    // The fixture's "Old idea" is already in the Trash (deleted through core, so with a date: ADR 050).
    await expect(trashIcon(page)).toHaveAccessibleName('Trash, 1 item');
    await expect(sidebar(page).locator('.badge')).toHaveText('1');
    await deleteTask(page, 'Evolu spike'); // with its 7 subtasks, at every level, done ones too
    await deleteTask(page, 'Send invoice');
    await expect(trashIcon(page)).toHaveAccessibleName('Trash, 3 items');
    await expect(sidebar(page).locator('.badge')).toHaveText('3');

    await trashIcon(page).click();
    await expect(screenTitle(trash(page))).toHaveText('Trash');
    await expect(trash(page)).toContainText('3 items');
    await expect(trash(page).getByRole('option').locator('.task-title')).toHaveText([
      'Send invoice',
      'Evolu spike',
      'Old idea',
    ]); // newest first
    await expect(trashRow(page, 'Evolu spike')).toContainText('Evolu spike and 7 subtasks');
    await expect(trashRow(page, 'Evolu spike').locator('.when')).toHaveText(/\d/);
    await expect(trashRow(page, 'Old idea').locator('.when')).toHaveText(/\d/);
    await expect(trashIcon(page)).toHaveClass(/\bon\b/);
  });

  test('[UI-63] [CMD-15] a new task whose creation is undone never shows in the Trash', async ({ app: page }) => {
    await enterTasks(page, ['Buy milk'], `${mod}+n`);
    await page.keyboard.press(`${mod}+z`); // Undo the new task
    await expect(row(page, 'Buy milk')).toHaveCount(0);
    await expect(sidebar(page).locator('.badge')).toHaveText('1'); // only the fixture's "Old idea"
    await trashIcon(page).click();
    await expect(trash(page).getByRole('option').locator('.task-title')).toHaveText(['Old idea']);
  });

  test('[UI-63] the rows keep the focus and name the selected one as active, as ↓ and ↑ move (R-82)', async ({
    app: page,
  }) => {
    await deleteTask(page, 'Evolu spike');
    await deleteTask(page, 'Send invoice');
    await trashIcon(page).click();
    const list = trash(page).getByRole('listbox', { name: 'Deleted tasks' });
    for (const [key, title] of [
      ['ArrowDown', 'Send invoice'],
      ['ArrowDown', 'Evolu spike'],
      ['ArrowUp', 'Send invoice'],
    ] as const) {
      await page.keyboard.press(key);
      await expect(trashRow(page, title)).toHaveAttribute('aria-selected', 'true');
      await expect(list).toHaveAttribute(
        'aria-activedescendant',
        (await trashRow(page, title).getAttribute('id')) ?? 'no id',
      );
    }
    await expect(list).toBeFocused();
  });

  test('[CMD-32] [TREE-16] [TREE-17] ↓, R restores and ⌫ deletes forever, with Undo; Esc goes back', async ({
    app: page,
  }) => {
    await deleteTask(page, 'Evolu spike');
    await deleteTask(page, 'Send invoice');
    await trashIcon(page).click();
    await page.keyboard.press('n'); // not a key of the Trash: nothing happens
    await expect(trash(page)).toBeVisible();

    await page.keyboard.press('ArrowDown');
    await expect(trashRow(page, 'Send invoice')).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('r');
    await expect(toast(page)).toContainText('Restored “Send invoice”');
    await expect(trashRow(page, 'Send invoice')).toHaveCount(0);
    await expect(trashRow(page, 'Evolu spike')).toHaveAttribute('aria-selected', 'true'); // the next row takes over

    await page.keyboard.press('Backspace');
    await expect(toast(page)).toContainText('Deleted “Evolu spike” forever');
    await expect(trash(page).getByRole('option').locator('.task-title')).toHaveText(['Old idea']);
    await expect(sidebar(page).locator('.badge')).toHaveText('1');
    await page.keyboard.press(`${mod}+z`); // Undo
    await expect(trashRow(page, 'Evolu spike')).toHaveCount(1);

    await page.keyboard.press('Escape');
    await expect(trash(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible(); // back in its old place
  });

  test('[UI-63] the row buttons and right-click menu restore and delete forever; Empty trash empties it', async ({
    app: page,
  }) => {
    await deleteTask(page, 'Evolu spike');
    await deleteTask(page, 'Send invoice');
    await trashIcon(page).click();

    await trashRow(page, 'Send invoice').hover();
    await expect(trashRow(page, 'Send invoice').getByRole('button', { name: 'Restore' })).toHaveAttribute(
      'title',
      `Restore (${k('R')})`,
    );
    await trashRow(page, 'Send invoice').getByRole('button', { name: 'Restore' }).click();
    await expect(trashRow(page, 'Send invoice')).toHaveCount(0);

    await trashRow(page, 'Evolu spike').click({ button: 'right' });
    const menu = page.getByRole('menu', { name: 'Deleted task actions' });
    await expect(menu.getByRole('menuitem')).toHaveText([`Restore${k('R')}`, `Delete forever${k('Backspace')}`]);
    await page.keyboard.press('Escape');

    await page.keyboard.press('Escape'); // back to the list ([CMD-32]); the Trash opens again with nothing selected
    await trashIcon(page).click();
    await queueIdle(page); // the opening job draws the rows again: a press on the first drawing's row would hold a gone element
    await longPress(trashRow(page, 'Evolu spike'), menu); // [UI-63] R-206: a long-press selects the row pressed and opens its menu
    await expect(page.locator('[role=option][aria-selected=true]')).toHaveText([/Evolu spike/]);
    await page.keyboard.press('Escape');

    await trash(page).getByRole('button', { name: 'Empty trash' }).click();
    await expect(toast(page)).toContainText('Emptied the Trash');
    await expect(trash(page)).toContainText('Nothing in the Trash');
    await expect(trash(page).getByRole('button', { name: 'Empty trash' })).toHaveCount(0);
    await expect(sidebar(page).locator('.badge')).toHaveCount(0); // an empty Trash has no badge
    await expect(trashIcon(page)).toHaveAccessibleName('Trash');
  });

  test('[UI-63] a right-click in the list but on no row opens nothing, and no menu appears once a row is selected (OQ-23)', async ({
    app: page,
  }) => {
    await trashIcon(page).click();
    const list = trash(page).getByRole('listbox', { name: 'Deleted tasks' });
    const box = await list.boundingBox();
    if (!box) throw new Error('the Trash list is not drawn');
    await list.click({ button: 'right', position: { x: box.width / 2, y: box.height - 8 } }); // below the one row
    await trashRow(page, 'Old idea').click();
    await queueIdle(page);
    await expect(page.getByRole('menu', { name: 'Deleted task actions' })).toHaveCount(0);
    await page.keyboard.press('r'); // [CMD-32] the keys reach the Trash
    await expect(trashRow(page, 'Old idea')).toHaveCount(0);
  });
});
