import type { Locator, Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pinAsView } from './support/entry';
import { mod } from './support/keys';
import { screenTitle, sidebar } from './support/landmarks';
import { openView } from './support/screens';

// [UI-115] ADR 218 decision 7: views and sidebar groups dragged in the sidebar by the mouse.

const view = (page: Page, name: string) => sidebar(page).getByRole('button', { name: new RegExp(`^${name}`) });
/** The sidebar's headings and views top to bottom, as their text (a heading's in its own letters, not its capitals). */
const shown = (page: Page) => sidebar(page).locator('.section, [data-view-id] .name').allTextContents();
/** What the sidebar shows from the heading `from` on, polled until it settles to `expected`. */
const expectFrom = (page: Page, from: string, expected: string[]) =>
  expect
    .poll(async () => {
      const all = (await shown(page)).map((t) => t.trim());
      return all.slice(all.indexOf(from));
    })
    .toEqual(expected);

/** Presses `from` and moves to `to`'s point `at` (a fraction of its height), held; `drop` lets go there. */
async function dragTo(page: Page, from: Locator, to: Locator, at: number, o: { drop?: boolean } = {}) {
  const a = (await from.boundingBox())!;
  await page.mouse.move(a.x + 30, a.y + a.height / 2);
  await page.mouse.down();
  const b = (await to.boundingBox())!;
  await page.mouse.move(b.x + 30, b.y + b.height * at, { steps: 8 });
  if (o.drop !== false) await page.mouse.up();
}

test('[UI-115] a view dropped between two views takes that place, on a heading goes last; a heading reorders the groups; Esc cancels', async ({
  app: page,
}) => {
  await pinAsView(page, 'Send invoice', 'Admin');
  await openView(page, 'All tasks');
  await pinAsView(page, 'Pay property tax', 'Home');
  await expectFrom(page, 'Admin', ['Admin', 'Send invoice', 'Home', 'Pay property tax']);

  // a heading dropped on the upper half of the first group goes before it
  const headings = sidebar(page).locator('[data-group-id]');
  await dragTo(page, headings.last(), headings.first(), 0.3);
  await expect(headings).toHaveText(['Home', 'Admin']);

  // a view dropped on the upper half of a view in another group goes before it, there; its old group is then empty, hidden
  await dragTo(page, view(page, 'Send invoice'), view(page, 'Pay property tax'), 0.3);
  await expect(headings).toHaveText(['Home']);
  await expectFrom(page, 'Home', ['Home', 'Send invoice', 'Pay property tax']);
  await page.keyboard.press(`${mod}+z`); // one step
  await expect(headings).toHaveText(['Home', 'Admin']);

  // while a view is dragged, an empty group's heading shows, and Saved views'; Esc cancels and they go
  await dragTo(page, view(page, 'Send invoice'), view(page, 'Pay property tax'), 0.3);
  await dragTo(page, view(page, 'Pay property tax'), headings.first(), 0.5, { drop: false });
  await expect(headings).toHaveText(['Home', 'Admin']);
  await expect(sidebar(page).getByText('Saved views')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Drop hint' })).toContainText('Drop between views to move it');
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(headings).toHaveText(['Home']);
  await expect(sidebar(page).getByText('Saved views')).toHaveCount(0);

  // dropped on a heading, last in that group; a click still opens a view
  await dragTo(page, view(page, 'Send invoice'), headings.first(), 0.5);
  await expectFrom(page, 'Home', ['Home', 'Pay property tax', 'Send invoice']);
  await openView(page, 'Send invoice');
  await expect(screenTitle(page)).toHaveText('Send invoice');
});
