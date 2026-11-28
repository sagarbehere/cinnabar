import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { palette, pinAsView } from './support/entry';
import { sidebar, toast, viewEditor, viewsBack } from './support/landmarks';
import { queueIdle } from './support/queue';
import { smallTargets } from './support/phone';
import { row, taskPane } from './support/rows';
import { liftAndLetGo, longPress, tap, tapAsIOSDelivers } from './support/touch';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

// [UI-83] [UI-26] ADR 173 decision 2, D77: on the phone a long-press opens a view's menu on the views screen (without
// opening the view) and a row's menu on a view's list, with the drag's results; Back closes either first (B-67). The
// menus' items and their targets are the store's (`menus.test.ts`): this proves the wiring.

const viewMenu = (page: Page) => page.getByRole('menu', { name: 'View actions' });
const rowMenu = (page: Page) => page.getByRole('menu', { name: 'Task actions' });

test('@phone [UI-83] [UI-87] a long-press on a view opens its menu without opening it; Back closes the menu, and its item acts on the view pressed', async ({
  app: page,
}) => {
  await viewsBack(page).tap(); // "‹": the views screen
  const views = sidebar(page);
  await longPress(views.getByRole('button', { name: /^Today/ }), viewMenu(page));
  await expect(viewMenu(page).getByRole('menuitem')).toHaveText([
    /Edit view…/,
    /Change icon…/,
    /Reset view to default/,
    /Move view up/,
    /Move view down/,
    /Unpin from sidebar/,
    /Delete view/,
  ]);
  await page.goBack(); // B-67: Back closes the menu first
  await expect(viewMenu(page)).toBeHidden();
  await expect(views).toBeVisible(); // still the views screen: the view wasn't opened
  await longPress(views.getByRole('button', { name: /^Someday/ }), viewMenu(page));
  await viewMenu(page)
    .getByRole('menuitem', { name: /Unpin from sidebar/ })
    .tap();
  await expect(views.getByRole('button', { name: /^Someday/ })).toHaveCount(0);
  await expect(views.getByRole('button', { name: /^Inbox/ })).toBeVisible(); // the open view kept its place
});

test('@phone [UI-114] [UI-83] a long-press on a sidebar group’s heading opens its menu; Rename sidebar group… opens its name field in Settings', async ({
  app: page,
}) => {
  await pinAsView(page, 'Send invoice', 'Admin');
  await viewsBack(page).tap();
  const heading = sidebar(page).locator('[data-group-id]');
  await longPress(heading, viewMenu(page));
  await expect(viewMenu(page).getByRole('menuitem')).toHaveText([
    /Rename sidebar group…/,
    /Move sidebar group up/,
    /Move sidebar group down/,
    /Delete sidebar group/,
  ]);
  await viewMenu(page)
    .getByRole('menuitem', { name: /Rename sidebar group…/ })
    .tap();
  await expect(page.getByRole('textbox', { name: 'Sidebar group name' })).toBeFocused();
});

test('@phone [UI-26] [UI-87] a long-press on a row opens its menu with Indent and Outdent after Move to…; Back closes it, and Indent nests the row', async ({
  app: page,
}) => {
  await liftAndLetGo(row(page, 'Call electrician'), rowMenu(page));
  await expect(rowMenu(page).getByRole('menuitem', { name: /Indent/ })).toBeVisible();
  await page.goBack();
  await expect(rowMenu(page)).toBeHidden();
  await expect(row(page, 'Call electrician')).toBeVisible(); // the list, still: Back closed the menu alone
  await liftAndLetGo(row(page, 'Call electrician'), rowMenu(page));
  await rowMenu(page)
    .getByRole('menuitem', { name: /Indent/ })
    .tap();
  await expect(row(page, 'Call electrician')).toHaveAttribute('aria-level', '2');
});

// [UI-32] [UI-94] B-70: the menus' items a finger's size, at the smallest text size and the largest.
for (const size of [TEXT_SIZES.min, TEXT_SIZES.max])
  test(`@phone [UI-83] [UI-26] [UI-32] [UI-94] the long-press menus’ items are a finger’s size at ${size}px`, async ({
    app: page,
  }) => {
    await palette(page, 'Text size');
    await page.keyboard.press(size === TEXT_SIZES.min ? 'Home' : 'End');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', `${size}px`);
    await liftAndLetGo(row(page, 'Send invoice'), rowMenu(page));
    expect(await smallTargets(page, { within: '[role=menu]', scroll: true })).toEqual({ small: [], unjudged: [] });
    await page.goBack();
    await viewsBack(page).tap();
    await longPress(sidebar(page).getByRole('button', { name: /^Today/ }), viewMenu(page));
    expect(await smallTargets(page, { within: '[role=menu]', scroll: true })).toEqual({ small: [], unjudged: [] });
  });

// [UI-50] B-92 (review note F1 of f6bf586): after a tap, WebKit sends a mouse's move while the finger is held; it cancelled the long-press.
test('@phone [UI-50] B-92: a long-press right after a task is completed by its circle still opens the row’s menu', async ({
  app: page,
}) => {
  await row(page, 'Send invoice').getByRole('checkbox').tap();
  await expect(page.getByRole('status', { name: 'Notifications' })).toContainText('Completed');
  const menu = page.getByRole('menu');
  await liftAndLetGo(row(page, 'Raw SQL WHERE through Kysely'), menu);
  await expect(menu.getByRole('menuitem', { name: 'Indent' })).toBeVisible();
});

// [UI-50] B-107: a finger's tap outside an open menu only closes it, as on iOS. On the owner's iPhone the tap reached
// what it landed on (another row's circle completed it, the row opened its screen), though the open menu turns off the
// page's pointer events; Playwright's WebKit hits nothing there, so the tap is sent to the row as the iPhone sent it.
test('@phone [UI-50] a tap outside a long-press menu, on another row’s circle or the row, only closes the menu', async ({
  app: page,
}) => {
  for (const on of ['circle', 'row'] as const) {
    const other = row(page, 'Send invoice');
    const landed = await (on === 'circle' ? other.getByRole('checkbox') : other.locator('.title')).elementHandle(); // found before: an open menu hides the rest from the accessibility tree
    await liftAndLetGo(row(page, 'Call electrician'), rowMenu(page));
    await tapAsIOSDelivers(landed);
    await expect(rowMenu(page)).toBeHidden();
    await queueIdle(page); // what the tap would have run has run
    await expect(other.getByRole('checkbox')).toHaveAttribute('aria-checked', 'false');
    await expect(toast(page)).not.toContainText('Completed');
    await expect(taskPane(page)).toBeHidden(); // no task's screen opened
  }
});

// R-371: iOS moves no focus at a tap on empty space, so the value box isn't blurred there; its list closes on the press.
test('@phone [UI-97] a value box’s list of matches closes at a tap outside it and its box', async ({ app: page }) => {
  await viewsBack(page).tap();
  await sidebar(page).getByRole('button', { name: 'New view' }).tap();
  const editor = viewEditor(page, 'new');
  await editor.getByRole('button', { name: '+ Add condition' }).last().tap();
  await editor.getByRole('combobox', { name: 'Field', exact: true }).last().selectOption('tags');
  await editor.getByRole('combobox', { name: 'Operator' }).last().selectOption('has_any');
  const box = editor.getByRole('combobox', { name: 'Value', exact: true }).last();
  await box.fill('');
  await box.pressSequentially('ho');
  const matches = page.getByRole('listbox', { name: 'Value', exact: true });
  await expect(matches.getByRole('option')).toHaveText(['#home']);
  await tap(editor.getByText('Show tasks matching')); // words, no control: the focus stays in the box
  await expect(box).toBeFocused();
  await expect(matches).toBeHidden();
  await expect(box).toHaveValue('ho'); // what was typed stays
  await box.tap(); // back in the box: the list again (review F1 of c18a507)
  await expect(matches.getByRole('option')).toHaveText(['#home']);
});
