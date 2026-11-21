import type { Page } from '@playwright/test';
import { expect, openApp, test } from './support/fixtures';
import { filterBy, palette, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane } from './support/rows';
import { pastCountdown, WATCHED_LINGER } from './support/timing';
import { help, screenTitle, sidebar, viewEditor, viewSubtitle, editViewByMenu } from './support/landmarks';
import { holdQueue, queueIdle, releaseQueue } from './support/queue';
import { SHEET_GROUPS } from '../../packages/core/src/commands/shortcut-sheet';

const bar = (page: Page) => page.getByRole('search', { name: 'Quick filter' });
const field = (page: Page) => bar(page).getByRole('textbox', { name: 'Quick filter' });
const electrician = 'Call electrician about the inverter';

test.describe('quick filter', () => {
  test('[UI-59] F opens it; a filter narrows the list and the count; Esc clears it', async ({ app: page }) => {
    await expect(viewSubtitle(page)).toContainText('11 tasks');
    await page.keyboard.press('f');
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveAttribute('placeholder', /^Any filter \(.*, …\) or words from a title$/); // not just a few kinds
    await page.keyboard.type('#calls');
    await expect(row(page, electrician)).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0);
    await expect(viewSubtitle(page)).toContainText('1 of 11 tasks');
    await expect(bar(page)).toContainText('1 of 11 tasks');
    await expect(sidebar(page).getByRole('button', { name: /^Today/ })).toContainText('11'); // the sidebar's count stays
    await page.keyboard.press('Escape');
    await expect(bar(page)).toHaveCount(0);
    await expect(page.getByRole('tree')).toBeFocused(); // [CMD-32] the list takes the keys back (R-266)
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(viewSubtitle(page)).toContainText('11 tasks');
    await expect(viewSubtitle(page)).not.toContainText(' of ');
  });

  test('[UI-59] [UI-04] in a view whose count the sidebar doesn’t show, the header still says “N of M tasks” (R-12)', async ({
    app: page,
  }) => {
    await page.keyboard.press(`${mod}+3`);
    await expect(screenTitle(page)).toHaveText('Upcoming');
    const total = (await viewSubtitle(page).textContent())?.match(/(\d+) tasks?$/)?.[1];
    expect(Number(total)).toBeGreaterThan(0);
    await filterBy(page, 'zzzz');
    await expect(viewSubtitle(page)).toHaveText(new RegExp(` · 0 of ${total} tasks?$`));
  });

  test('[UI-59] [UI-86] plain words search titles; a half-typed filter keeps the last one and says why, under the bar and on hover', async ({
    app: page,
  }) => {
    await page.getByRole('button', { name: 'Quick filter' }).click(); // the header's button
    await field(page).fill('INVOICE');
    await expect(bar(page)).toContainText('Titles containing “INVOICE”');
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(row(page, electrician)).toHaveCount(0);
    await field(page).fill('invoice &');
    await expect(bar(page)).toContainText('Not a filter yet');
    await expect(bar(page).getByText('Not a filter yet')).toHaveAttribute('title', /^Expected /); // hovering says why
    await field(page).fill('colour = red');
    await expect(bar(page).getByText('Not a filter yet')).toHaveAttribute('title', 'Unknown field "colour".');
    await expect(page.getByText('Unknown field "colour".', { exact: true })).toBeVisible(); // written under the bar, where a touch reaches it
    await expect(row(page, 'Send invoice')).toBeVisible(); // still the last filter that parsed
    await expect(row(page, electrician)).toHaveCount(0);
  });

  test('[UI-59] ↓ moves into the list; leaving the view clears the quick filter', async ({ app: page }) => {
    await filterBy(page, '#calls');
    await expect(row(page, 'Send invoice')).toHaveCount(0);
    await page.keyboard.press('ArrowDown');
    await expect(page.getByRole('tree')).toBeFocused();
    await expect(page.locator('[role=treeitem][aria-selected=true]')).toHaveCount(1);
    await expect(page.locator('[role=treeitem][aria-selected=true]')).toContainText(/Home|Call electrician/); // a row of the narrowed list
    await sidebar(page)
      .getByRole('button', { name: /^Upcoming/ })
      .click();
    await expect(bar(page)).toHaveCount(0);
    await sidebar(page)
      .getByRole('button', { name: /^Today/ })
      .click();
    await expect(bar(page)).toHaveCount(0);
    await expect(row(page, 'Send invoice')).toBeVisible();
  });

  for (const typed of ['invoice', 'electrician']) {
    // two filters, each from a fresh start (pattern J)
    test(`[UI-59] [CMD-28] B-160 review F2 of 043eabb: F and “${typed}” typed behind a slow write, ↓ pressed in the bar while its letters wait: ↓ selects in the narrowed list`, async ({
      app: page,
    }) => {
      await holdQueue(page);
      await page.keyboard.press('f');
      const afterF = holdQueue(page); // a second hold, behind F's job: in effect once the bar has opened
      await page.keyboard.type(typed); // typed ahead for the bar F opens (B-58)
      await releaseQueue(page); // the first hold: the bar opens and takes the focus
      await afterF;
      await expect(field(page)).toBeFocused();
      await page.keyboard.press('ArrowDown'); // in the bar while its letters still wait: acts at its turn (B-95), after the narrowing they queue
      await releaseQueue(page);
      await queueIdle(page);
      await expect(row(page, typed === 'invoice' ? electrician : 'Send invoice')).toHaveCount(0); // narrowed
      const first = await page.locator('[role=treeitem] .title').first().textContent(); // its first row (a dimmed parent, maybe)
      await expect(page.locator('[role=treeitem][aria-selected=true] .title')).toHaveText(first ?? ''); // ↓ chose in the narrowed list
    });
  }

  test('[UI-59] Save as view makes a new view of the view’s filter and the typed one', async ({ app: page }) => {
    await filterBy(page, '#calls');
    await bar(page).getByRole('button', { name: 'Save as view' }).click();
    const editor = viewEditor(page, 'new');
    await expect(editor.getByRole('textbox', { name: 'View name' })).toHaveValue('Today · #calls');
    await editor.getByRole('tab', { name: 'Text' }).click();
    await expect(editor.getByRole('textbox', { name: 'Filter text' })).toHaveValue(
      /do ≤ today.*#calls|do <= today.*#calls/,
    );
    await editor.getByRole('button', { name: 'Save view' }).click();
    await expect(screenTitle(page)).toHaveText('Today · #calls');
    await expect(bar(page)).toHaveCount(0);
    await expect(row(page, electrician)).toBeVisible();
    await expect(row(page, 'Send invoice')).toHaveCount(0);
  });

  test('[UI-59] Save as view by keyboard: the palette offers it while the bar holds a filter (R-148, Q75)', async ({
    app: page,
  }) => {
    await filterBy(page, '#calls');
    await page.keyboard.press('ArrowDown'); // into the list, the bar still open
    await palette(page, 'Save as view');
    await expect(viewEditor(page, 'new').getByRole('textbox', { name: 'View name' })).toHaveValue('Today · #calls');
  });

  test('[CMD-32] [UI-59] with the bar open and the list holding the keys, the row editor ending hands them back to the list (review F1 of 55f5359)', async ({
    app: page,
  }) => {
    await filterBy(page, '#calls');
    await row(page, electrician).click(); // the list has the keys, the bar still open
    await page.keyboard.press('Enter'); // the row editor
    await expect(page.getByRole('tree').getByRole('combobox', { name: 'Title' })).toBeFocused();
    await page.keyboard.press('Enter'); // saved: the editor ends
    await expect(page.getByRole('tree').getByRole('combobox', { name: 'Title' })).toHaveCount(0);
    await expect(page.getByRole('tree')).toBeFocused();
    await expect(bar(page)).toBeVisible();
  });

  test('[UI-59] a task that stops matching the typed filter lingers, marked as hidden by it', async ({ page }) => {
    await openApp(page, { linger: WATCHED_LINGER });
    await filterBy(page, '#calls');
    await row(page, electrician).click();
    await page.keyboard.press('#');
    await pickerOpen(page, 'Tags');
    await page.keyboard.type('calls');
    await page.getByRole('option', { name: '#calls' }).click();
    await page.keyboard.press('Escape');
    await expect(row(page, electrician)).toContainText('hidden by the quick filter');
    await expect(row(page, electrician)).toHaveCount(0, { timeout: pastCountdown(WATCHED_LINGER) });
  });

  test('[UI-04] [VIEW-04] the pill only shows the filter; the view options button opens the editor', async ({
    app: page,
  }) => {
    const pill = page.getByTitle(/^Filter:/);
    await expect(pill).toBeVisible();
    await expect(page.getByRole('button', { name: /^open/ })).toHaveCount(0); // not a button
    await pill.click();
    await expect(viewEditor(page)).toHaveCount(0);
    await editViewByMenu(page);
    await expect(viewEditor(page)).toBeVisible();
  });
});

test.describe('help', () => {
  const syntaxPane = (page: Page) => page.getByRole('complementary', { name: 'Help: Filter syntax' });

  test('[UI-60] "Syntax" opens Filter syntax beside the list; reading it changes nothing; Esc and × close it', async ({
    app: page,
  }) => {
    await filterBy(page, '#calls');
    await expect(bar(page).getByRole('button', { name: 'Syntax' })).toHaveCount(0); // only while the text isn't a filter
    await field(page).fill('invoice &');
    await bar(page).getByRole('button', { name: 'Syntax' }).click();
    await expect(syntaxPane(page)).toBeVisible();
    await expect(syntaxPane(page)).toContainText('priority = P1');
    await expect(syntaxPane(page).getByRole('button')).toHaveCount(1); // read-only: the only button is Close
    await expect(syntaxPane(page).getByRole('button', { name: 'Close help' })).toBeVisible();
    await syntaxPane(page).getByText('open & #calls').click(); // clicking an example does nothing
    await expect(field(page)).toHaveValue('invoice &');
    await expect(row(page, electrician)).toBeVisible(); // the list stays beside it (still #calls, the last filter)
    await field(page).fill('invoice'); // and you can keep typing
    await expect(row(page, 'Send invoice')).toBeVisible();
    await expect(row(page, electrician)).toHaveCount(0);
    await expect(syntaxPane(page)).toBeVisible();
    await syntaxPane(page).getByRole('button', { name: 'Close help' }).click();
    await expect(syntaxPane(page)).toHaveCount(0);

    // ⌘K opens it too; Esc in the list closes it; opening a task's details replaces it.
    await page.getByRole('tree').focus();
    await palette(page, 'Filter syntax');
    await expect(syntaxPane(page)).toBeVisible();
    await page.getByRole('tree').focus();
    await page.keyboard.press('Escape');
    await expect(syntaxPane(page)).toHaveCount(0);
    await palette(page, 'Filter syntax');
    await row(page, 'Send invoice').dblclick();
    await expect(taskPane(page)).toBeVisible();
    await expect(syntaxPane(page)).toHaveCount(0);
  });

  test('[UI-60] ? opens Help on Keyboard shortcuts; its other tab is Filter syntax; the footer icon and Esc', async ({
    app: page,
  }) => {
    await page.keyboard.press('?');
    const screen = help(page);
    await expect(screenTitle(screen)).toHaveText('Keyboard shortcuts');
    const keys = screen.getByLabel('Keyboard shortcuts', { exact: true });
    await expect(keys).toContainText('Delete task');
    await expect(keys).toContainText('In the entry row: add it and start another');
    await expect(keys.locator('h3')).toHaveText(SHEET_GROUPS.map(([heading]) => heading)); // [UI-60] every scope (ADR 102, P4), from the sheet's catalogue
    await screen.getByRole('button', { name: 'Filter syntax' }).click();
    await expect(screen.getByLabel('Filter syntax', { exact: true })).toContainText('title contains "invoice"');
    await page.keyboard.press('Escape');
    await expect(screen).toHaveCount(0);
    await expect(page.getByRole('tree')).toBeVisible();

    // Settings has no Help any more; the footer's Help icon opens it.
    const views = sidebar(page);
    await views.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByRole('navigation', { name: 'Settings sections' }).getByRole('button')).toHaveText([
      'General',
      'Notifications',
      'Views',
      'Properties',
      'Tags',
      'Data',
      'Sync',
    ]);
    await views.getByRole('button', { name: 'Help' }).click();
    await expect(screen).toBeVisible();
    await expect(views.getByRole('button', { name: 'Help' })).toHaveAttribute('title', 'Help'); // help.open has no key ([UI-62], ADR 101)
  });
});
