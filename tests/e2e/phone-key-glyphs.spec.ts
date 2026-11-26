import { expect, test } from './support/fixtures';
import { openQuickAdd, palette, quickAddField, quickAddSheet } from './support/entry';
import { sidebar } from './support/landmarks';
import { liftAndLetGo } from './support/touch';
import { openHelp, openView } from './support/screens';

// [UI-86] ADR 173 decision 7, D78: no key glyphs on the phone until a key is pressed; a touch hides them again, and typing
// in a field doesn't count as a key. The rule's cases are `key-hints.test.ts`, what the store draws `menus.test.ts`: this
// proves the window's listeners and an open dialog following them.

test('@phone [UI-86] no glyphs before any input or after typing a title; a key brings them to an open dialog, a touch takes them away; Help keeps its keys', async ({
  app: page,
}) => {
  const quickFind = sidebar(page).getByRole('button', { name: /Quick find/ });
  await page.goBack(); // the views screen, with no press yet
  await expect(quickFind).toHaveText('Quick find'); // no ⌘K beside it
  await openView(page, 'Inbox', 'tap');

  await openQuickAdd(page);
  await quickAddField(page).pressSequentially('Buy milk'); // an on-screen keyboard's keys, into a text field
  await page.keyboard.press('Enter'); // its return key: Add
  await expect(quickAddSheet(page)).toBeHidden();
  await page.goBack(); // the views screen, with no press since the typing
  await expect(quickFind).toHaveText('Quick find'); // typing a title brought no glyphs back
  await openView(page, 'Inbox', 'tap');
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await liftAndLetGo(page.getByRole('treeitem').first(), menu);
  await expect(menu.getByRole('menuitem', { name: /Delete task/ })).toHaveText('Delete task'); // no ⌫
  await page.goBack();

  await palette(page, 'Text size'); // ⌘K: a key outside a text field
  const panel = page.getByRole('dialog', { name: 'Text size' });
  const done = panel.getByRole('button', { name: /Done/ });
  await expect(done.locator('kbd')).toHaveText('⏎');
  await panel.getByRole('heading').tap();
  await expect(done.locator('kbd')).toHaveCount(0); // the open dialog follows the touch
  await page.keyboard.press('Tab');
  await expect(done.locator('kbd')).toHaveText('⏎');
  await done.tap(); // a touch again: glyphs hidden

  await page.goBack(); // the views screen
  await openHelp(page, 'tap');
  await page.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'Creating tasks' }).tap(); // [UI-87] its list of pages first
  await expect(page.getByRole('main').locator('kbd').first()).toHaveText('⏎'); // Help's pages are a reference to the keys: as this platform shows them ({keys:Enter}), after a touch too
});
