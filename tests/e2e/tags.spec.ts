// Tags (ADR 038): typed several at once and completed from existing ones, clicked to show their
// tasks, and managed in Settings → Tags.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { syncedChange } from './support/device';
import { entryOpen, palette, pickerOpen } from './support/entry';
import { mod } from './support/keys';
import { row, taskPane as pane } from './support/rows';
import { screenTitle, settings, toast } from './support/landmarks';
import { openSettings, openViewByKey } from './support/screens';

const quickField = (page: Page) =>
  page.getByRole('search', { name: 'Quick filter' }).getByRole('textbox', { name: 'Quick filter' });
const tagList = (page: Page) => settings(page).getByRole('navigation', { name: 'Tags' });
const tagPanel = (page: Page) => settings(page).getByRole('region', { name: 'Tag', exact: true });
const tagItem = (page: Page, tag: string) => tagList(page).getByRole('button', { name: new RegExp(`^#${tag}\\b`) });

const PHOTOS = 'Clean up photo library';
/** The rows with this tag (a filtered view also shows their parents, dimmed, for context). */
const tagged = (page: Page, tag: string) =>
  page.getByRole('treeitem').filter({ has: page.getByRole('button', { name: `#${tag}`, exact: true }) });

async function allTasks(page: Page) {
  await openViewByKey(page, 7); // the tasks stay in view while their tags change
  await expect(screenTitle(page)).toHaveText('All tasks');
  await expect(row(page, PHOTOS)).toBeVisible();
}

async function openTags(page: Page) {
  await openSettings(page, 'key');
  await settings(page)
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'Tags' })
    .click();
  await expect(tagList(page)).toBeVisible();
}

/** [UI-66] All tasks, quick-filtered to the tag. */
async function showsTag(page: Page, tag: string) {
  await expect(screenTitle(page)).toHaveText('All tasks');
  await expect(quickField(page)).toHaveValue(`#${tag}`);
}

test.describe('the tag picker', () => {
  test('[CMD-34] [DATA-38] a word that can’t be a tag says why and Enter does nothing; Enter completes a prefix to the existing tag, "Create" last', async ({
    app: page,
  }) => {
    await allTasks(page);
    await row(page, PHOTOS).click();
    await page.keyboard.press('#');
    await pickerOpen(page, 'Tags');
    const field = page.getByRole('combobox', { name: 'Tags' });
    await page.keyboard.type('r&d');
    await expect(page.getByRole('option')).toHaveText(['A tag can’t contain “&”']);
    await page.keyboard.press('Enter');
    await expect(field).toHaveValue('r&d');
    await field.fill('adm');
    const options = page.getByRole('option');
    await expect(options.first()).toHaveText(/#admin/);
    await expect(options.last()).toHaveText('Create #adm');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Escape');
    await expect(row(page, PHOTOS)).toContainText('#admin');
    await expect(row(page, PHOTOS).getByRole('button', { name: /^#/ })).toHaveCount(2); // #home and #admin: not #adm, nor r&d
  });

  test('[CMD-34] a space or a comma separates tags: Enter adds them all, completed', async ({ app: page }) => {
    await allTasks(page);
    await row(page, PHOTOS).click();
    await page.keyboard.press('#');
    await pickerOpen(page, 'Tags');
    await page.keyboard.type('vp, #sync errands');
    await expect(page.getByRole('option')).toHaveText(['Add #vps #sync #errands']);
    await page.keyboard.press('Enter');
    // The picker stays open for more, with an empty field.
    await expect(page.getByRole('combobox', { name: 'Tags' })).toHaveValue('');
    await page.keyboard.press('Escape');
    for (const tag of ['home', 'vps', 'sync', 'errands'])
      await expect(row(page, PHOTOS).getByRole('button', { name: `#${tag}`, exact: true })).toBeVisible();
  });
});

test.describe('showing a tag’s tasks', () => {
  test('[UI-66] clicking a tag chip opens All tasks filtered by it, without selecting the row', async ({
    app: page,
  }) => {
    const electrician = 'Call electrician about the inverter';
    await expect(screenTitle(page)).toHaveText('Today');
    await row(page, electrician).getByRole('button', { name: '#calls' }).click();
    await showsTag(page, 'calls');
    await expect(tagged(page, 'calls')).toHaveCount(1);
    await expect(row(page, 'Pay property tax')).toHaveCount(0);
    await expect(row(page, electrician)).toHaveAttribute('aria-selected', 'false');
    // Clicking elsewhere on the row still selects it.
    await row(page, electrician).getByText(electrician).click();
    await expect(row(page, electrician)).toHaveAttribute('aria-selected', 'true');
  });

  test('[UI-66] the detail pane’s tags are links too; "+" opens the tag picker', async ({ app: page }) => {
    await allTasks(page);
    await row(page, 'Pay property tax').click();
    await page.keyboard.press('Space');
    await pane(page).getByRole('button', { name: 'Add or remove tags' }).click();
    await pickerOpen(page, 'Tags');
    await page.keyboard.press('Escape');
    await pane(page).getByRole('button', { name: '#admin' }).click();
    await showsTag(page, 'admin');
    await expect(tagged(page, 'admin')).toHaveCount(2);
    await expect(row(page, PHOTOS)).toHaveCount(0);
  });

  test('[UI-72] [UI-88] on the desktop a pick’s toast draws below the tag picker, which stays open; only the phone’s picker hosts it (review F1 of a40da5d)', async ({
    app: page,
  }) => {
    await allTasks(page);
    await row(page, PHOTOS).click();
    await page.keyboard.press('Space');
    await pane(page)
      .getByRole('button', { name: /^Add (or remove )?tags$/ })
      .click();
    await pickerOpen(page, 'Tags');
    await page.getByRole('dialog').getByRole('option').first().click();
    const said = /^[+−]#\S+$/; // [UI-72] ADR 229: which tag, and which way ("+#errand")
    await expect(page.getByText(said)).toBeVisible(); // at the page's bottom, under the picker's backdrop (Q56 (a))
    await expect(page.getByRole('dialog').getByText(said)).toHaveCount(0);
    await expect(page.getByRole('dialog')).toBeVisible();
  });

  test('[CMD-35] "Show tag…" in ⌘K picks a tag and shows its tasks', async ({ app: page }) => {
    await palette(page, 'show tag');
    await pickerOpen(page, 'Show tag…');
    await page.keyboard.type('vp');
    await page.keyboard.press('Enter');
    await showsTag(page, 'vps');
    await expect(tagged(page, 'vps')).toHaveCount(2);
    await expect(row(page, PHOTOS)).toHaveCount(0);
  });
});

test.describe('tags changed on another device', () => {
  // R-11: one tag list, reloaded by the refresh while something shows tags (ADR 057).
  const removed = (page: Page) => syncedChange(page, { tag: 'calls', values: { isDeleted: 1 } }); // its one task loses it elsewhere
  const back = (page: Page) => syncedChange(page, { tag: 'calls', values: { isDeleted: 0 } });
  const calls = (page: Page) => page.getByRole('option').filter({ hasText: '#calls' });

  test('[CMD-43] the entry row’s and the row editor’s completion follow a tag removed and brought back elsewhere', async ({
    app: page,
  }) => {
    await page.keyboard.press(`${mod}+N`);
    const input = await entryOpen(page);
    await page.keyboard.type('Ring the plumber #ca');
    await expect(calls(page)).toHaveCount(1);
    await removed(page);
    await expect(calls(page)).toHaveCount(0);
    await expect(input).toHaveValue('Ring the plumber #ca'); // [UI-53] the typing stays
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(input).toHaveCount(0);

    await allTasks(page);
    await row(page, PHOTOS).click();
    await page.keyboard.press('Enter'); // [UI-69] the row editor
    await page.keyboard.press('End');
    await page.keyboard.type(' #ca');
    await expect(page.getByRole('listbox')).toBeVisible();
    await expect(calls(page)).toHaveCount(0);
    await back(page);
    await expect(calls(page)).toHaveCount(1);
  });

  test('[CMD-34] [CMD-35] [UI-65] the tag picker, an open "Show tag…" and Settings → Tags follow a tag removed and brought back elsewhere', async ({
    app: page,
  }) => {
    await allTasks(page);
    await row(page, PHOTOS).click();
    await page.keyboard.press('#');
    await pickerOpen(page, 'Tags');
    await page.keyboard.type('ca');
    await expect(calls(page)).toHaveCount(1);
    await removed(page);
    await expect(calls(page)).toHaveCount(0);
    await page.keyboard.press('Escape');

    await palette(page, 'show tag');
    await pickerOpen(page, 'Show tag…');
    await expect(page.getByRole('option').filter({ hasText: '#vps' })).toHaveCount(1);
    await expect(calls(page)).toHaveCount(0);
    await back(page);
    await expect(calls(page)).toHaveCount(1);
    await page.keyboard.press('Escape');

    await openTags(page);
    await expect(tagItem(page, 'calls')).toHaveCount(1);
    await removed(page);
    await expect(tagItem(page, 'calls')).toHaveCount(0);
  });
});

test.describe('Settings → Tags', () => {
  test('[UI-65] lists every tag with its task count; the panel shows the selected one', async ({ app: page }) => {
    await openTags(page);
    await expect(tagList(page).getByRole('button')).toHaveText([
      '#admin2',
      '#calls1',
      '#home1',
      '#spike1',
      '#sync1',
      '#vps2',
    ]);
    await expect(tagItem(page, 'admin')).toHaveAttribute('aria-current', 'true');
    await tagList(page).focus();
    await tagItem(page, 'admin').focus();
    await page.keyboard.press('ArrowDown');
    await expect(tagItem(page, 'calls')).toHaveAttribute('aria-current', 'true');
    await expect(tagPanel(page).getByRole('heading')).toHaveText('#calls');
    await expect(tagPanel(page)).toContainText('1 task');
    await expect(tagPanel(page)).toContainText('No view mentions it.');
    await tagPanel(page).getByRole('button', { name: 'Show tasks' }).click();
    await showsTag(page, 'calls');
  });

  test('[UI-65] rename, merge into an existing tag, and delete; each can be undone', async ({ app: page }) => {
    await openTags(page);
    await tagItem(page, 'vps').click();
    const name = tagPanel(page).getByRole('textbox', { name: 'New name' });
    await name.fill('Server');
    await name.press('Enter');
    await expect(toast(page)).toContainText('Renamed #vps to #server · 2 tasks');
    await expect(tagItem(page, 'server')).toHaveAttribute('aria-current', 'true');
    await expect(tagItem(page, 'vps')).toHaveCount(0);

    // Into an existing tag: the button says it merges.
    await name.fill('sync');
    await expect(tagPanel(page).getByRole('button', { name: 'Merge into #sync' })).toBeVisible();
    await tagPanel(page).getByRole('button', { name: 'Merge into #sync' }).click();
    await expect(tagItem(page, 'sync')).toHaveText('#sync3');
    await expect(tagItem(page, 'server')).toHaveCount(0);

    // [DATA-38] A name that can't be a tag says why.
    await name.fill('deep work');
    await name.press('Enter');
    await expect(tagPanel(page).getByRole('alert')).toHaveText('A tag can’t contain a space.');

    await tagItem(page, 'home').click();
    await tagPanel(page).getByRole('button', { name: 'Delete…' }).click();
    await tagPanel(page).getByRole('button', { name: 'Delete #home from 1 task' }).click();
    await expect(toast(page)).toContainText('Deleted #home from 1 task');
    await expect(tagItem(page, 'home')).toHaveCount(0);
    await expect(tagPanel(page).getByRole('heading')).toHaveText('#spike'); // [UI-74] the next tag, not the first (2026-10-01 Q16)
    await expect(tagItem(page, 'spike')).toHaveAttribute('aria-current', 'true');
    await toast(page).getByRole('button', { name: 'Undo' }).click();
    await expect(tagItem(page, 'home')).toBeVisible();
  });

  test('[UI-65] [CMD-01] Delete… asks once more from the keyboard: Enter arms it and keeps the focus, Enter again deletes; another tag disarms it (ADR 104)', async ({
    app: page,
  }) => {
    await openTags(page);
    await tagItem(page, 'calls').click();
    await tagPanel(page).getByRole('button', { name: 'Delete…' }).focus();
    await page.keyboard.press('Enter');
    await expect(tagPanel(page).getByRole('button', { name: 'Delete #calls from 1 task' })).toBeFocused();
    await tagItem(page, 'home').click();
    await expect(tagPanel(page).getByRole('button', { name: 'Delete…' })).toBeVisible();
    await tagPanel(page).getByRole('button', { name: 'Delete…' }).focus();
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await expect(toast(page)).toContainText('Deleted #home from 1 task');
    await expect(tagItem(page, 'home')).toHaveCount(0);
  });
});
