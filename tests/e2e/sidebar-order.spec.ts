import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { filterBy, pinAsView } from './support/entry';
import { shownKeys } from './support/shown-keys';
import { screenTitle, sidebar, viewEditor } from './support/landmarks';
import { openView, openViewByKey } from './support/screens';

/** A sidebar view by its tooltip, "Name (⌘N)", so “Today” isn’t also “Today · #calls”. */
const link = (page: Page, name: string) => sidebar(page).locator(`[title^="${name} ("]`);

test('[CMD-45] ⌘8 opens the first view of the first group, made after a Saved view, and its tooltip says so', async ({
  app: page,
}) => {
  // A view in Saved views, made first: the quick filter's "Save as view" puts it in no group.
  await filterBy(page, '#calls');
  await page.getByRole('search', { name: 'Quick filter' }).getByRole('button', { name: 'Save as view' }).click();
  await viewEditor(page, 'new').getByRole('button', { name: 'Save view' }).click();
  await expect(screenTitle(page)).toHaveText('Today · #calls');
  await openView(page, link(page, 'Today')); // back to the list that shows the next task
  await pinAsView(page, 'Send invoice', 'Admin'); // in a group, made later: above Saved views
  await expect(sidebar(page).locator('.section')).toHaveText(['Admin', 'Saved views']);
  await expect(link(page, 'Send invoice')).toHaveAttribute('title', `Send invoice (${shownKeys('Mod+8')})`);
  await expect(link(page, 'Today · #calls')).toHaveAttribute('title', `Today · #calls (${shownKeys('Mod+9')})`);
  await openView(page, link(page, 'Today'));
  await expect(screenTitle(page)).toHaveText('Today');
  await openViewByKey(page, 8);
  await expect(screenTitle(page)).toHaveText('Send invoice');
  await openViewByKey(page, 9);
  await expect(screenTitle(page)).toHaveText('Today · #calls');
});
