import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { palette, pickerOpen, pinAsView } from './support/entry';
import { mod } from './support/keys';
import { queueIdle } from './support/queue';
import { row } from './support/rows';
import { screenTitleUnderMenu, sidebar, viewEditor } from './support/landmarks';

const menu = (page: Page) => page.getByRole('menu', { name: 'View actions' });

/** Pins "Send invoice" as a view in the group "Pinned", then goes back to Upcoming. */
async function pinSendInvoice(page: Page) {
  await pinAsView(page, 'Send invoice', 'Pinned');
  await sidebar(page)
    .getByRole('button', { name: /^Upcoming/ })
    .click();
  await expect(screenTitleUnderMenu(page)).toHaveText('Upcoming');
}

test.describe('sidebar menu', () => {
  test('[UI-57] a built-in view offers Edit view…, Change icon…, Reset view to default, Unpin and Delete, and right-clicking opens it', async ({
    app: page,
  }) => {
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click({ button: 'right' });
    await expect(screenTitleUnderMenu(page)).toHaveText('Upcoming');
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      'Edit view…',
      'Change icon…',
      'Reset view to default',
      'Move view up',
      'Move view down',
      'Unpin from sidebar',
      'Delete view',
    ]);
    await menu(page).getByRole('menuitem', { name: 'Edit view…' }).click();
    await expect(viewEditor(page).getByRole('textbox', { name: 'View name' })).toHaveValue('Upcoming');
  });

  test('[UI-57] [VIEW-16] a view you made: Unpin from sidebar keeps the view, Pin to sidebar puts it back', async ({
    app: page,
  }) => {
    await pinSendInvoice(page);
    const link = sidebar(page).getByRole('button', { name: /^Send invoice/ });
    await link.click({ button: 'right' });
    await expect(screenTitleUnderMenu(page)).toHaveText('Send invoice');
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      'Edit view…',
      'Change icon…',
      'Move view to sidebar group…',
      'Move view up',
      'Move view down',
      'Unpin from sidebar',
      'Delete view',
    ]);
    await menu(page).getByRole('menuitem', { name: 'Unpin from sidebar' }).click();
    await expect(link).toHaveCount(0);
    await expect(sidebar(page).getByText('Pinned')).toHaveCount(0); // an empty group isn't shown
    await expect(screenTitleUnderMenu(page)).toHaveText('Send invoice'); // still open, and still a view

    await palette(page, 'Pin to sidebar');
    await expect(link).toBeVisible();
  });

  test('[UI-57] Delete view removes a view you made; the task stays', async ({ app: page }) => {
    await pinSendInvoice(page);
    const link = sidebar(page).getByRole('button', { name: /^Send invoice/ });
    await link.click({ button: 'right' });
    await menu(page).getByRole('menuitem', { name: 'Delete view' }).click();
    await expect(link).toHaveCount(0);
    await sidebar(page)
      .getByRole('button', { name: /^Today/ })
      .click();
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  test('[UI-57] [UI-114] right-clicking the sidebar outside a view or a group’s heading opens nothing; Esc closes the menu', async ({
    app: page,
  }) => {
    await sidebar(page)
      .getByRole('button', { name: /^All tasks/ })
      .click();
    await queueIdle(page); // Today shows the same row: a right-click before All tasks' list replaces it can land on the row going (FLAKY in b2ede6f's full run)
    await row(page, 'Send invoice').click({ button: 'right' });
    await page.getByRole('menu', { name: 'Task actions' }).getByRole('menuitem', { name: 'Pin as view' }).click();
    await pickerOpen(page, 'Pin as view');
    await page.keyboard.type('Saved'); // "New group “Saved”" first, then "No group (Saved views)"
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter'); // in Saved views: a heading with no menu
    await sidebar(page).getByText('Saved views').click({ button: 'right' });
    await expect(menu(page)).toHaveCount(0);
    await sidebar(page)
      .getByRole('button', { name: /^Today/ })
      .click({ button: 'right' });
    await expect(menu(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
  });

  test('[UI-57] [UI-67] a right-click while the view editor holds changes asks first and shows no menu, after Keep editing or Discard either (OQ-23)', async ({
    app: page,
  }) => {
    await page.keyboard.press('/'); // Today's editor
    const text = viewEditor(page).getByRole('textbox', { name: 'Filter text' });
    await text.fill('open & #calls');
    const question = page.getByRole('alertdialog', { name: 'Unsaved changes' });
    const upcoming = sidebar(page).getByRole('button', { name: /^Upcoming/ });

    await upcoming.click({ button: 'right' });
    await expect(question).toBeVisible();
    await expect(menu(page)).toHaveCount(0);
    await question.getByRole('button', { name: 'Keep editing' }).click();
    await queueIdle(page);
    await expect(menu(page)).toHaveCount(0);
    await text.press('End');
    await page.keyboard.type(' & open'); // the keys reach the field: no menu holds them
    await expect(text).toHaveValue('open & #calls & open');

    await upcoming.click({ button: 'right' });
    await question.getByRole('button', { name: 'Discard' }).click();
    await expect(screenTitleUnderMenu(page)).toHaveText('Upcoming');
    await queueIdle(page);
    await expect(menu(page)).toHaveCount(0);
    await page.keyboard.press(`${mod}+k`);
    await pickerOpen(page);
    await page.keyboard.press('Escape');

    await upcoming.click({ button: 'right' }); // with the question answered, the menu is the view's again
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      'Edit view…',
      'Change icon…',
      'Reset view to default',
      'Move view up',
      'Move view down',
      'Unpin from sidebar',
      'Delete view',
    ]);
  });

  test('[UI-114] [CMD-62] a sidebar group’s heading: a right-click opens its menu, the first group’s Move up disabled; Move down and Delete act on it; Undo brings it back', async ({
    app: page,
  }) => {
    await pinSendInvoice(page); // in "Pinned"
    await sidebar(page)
      .getByRole('button', { name: /^All tasks/ })
      .click();
    await pinAsView(page, 'Pay property tax', 'Home');
    const headings = sidebar(page).locator('[data-group-id]');
    await expect(headings).toHaveText(['Pinned', 'Home']);
    await headings.first().click({ button: 'right' });
    await expect(menu(page).getByRole('menuitem')).toHaveText([
      'Rename sidebar group…',
      'Move sidebar group up',
      'Move sidebar group down',
      'Delete sidebar group',
    ]);
    await expect(menu(page).getByRole('menuitem', { name: 'Move sidebar group up' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await menu(page).getByRole('menuitem', { name: 'Move sidebar group down' }).click();
    await expect(headings).toHaveText(['Home', 'Pinned']);
    await headings.last().click({ button: 'right' });
    await menu(page).getByRole('menuitem', { name: 'Delete sidebar group' }).click();
    await expect(headings).toHaveText(['Home']); // its view now under Saved views
    await page.keyboard.press(`${mod}+z`);
    await expect(headings).toHaveText(['Home', 'Pinned']);
  });
});
