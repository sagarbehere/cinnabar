// [UI-74] One list cursor (R-27, ADR 068): ↑ ↓ and the selection after the selected item goes, in
// Settings → Properties, Views and Tags, the Trash and the task list.
import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { pinAsView } from './support/entry';
import { mod } from './support/keys';
import { row } from './support/rows';
import { selectedSettingsView } from './support/settings';

const settings = (page: Page) => page.getByRole('region', { name: 'Settings' });
const list = (page: Page, name: string) => settings(page).getByRole('navigation', { name });
const current = (page: Page, name: string) => list(page, name).locator('[aria-current="true"]');
const toast = (page: Page) => page.getByRole('status');

async function openSection(page: Page, section: 'Properties' | 'Views' | 'Tags') {
  await page.keyboard.press(`${mod}+,`);
  await settings(page).getByRole('button', { name: section, exact: true }).click();
}

test.describe('the list cursor', () => {
  test('[PROP-19] [UI-74] ↓ ↑ move through your properties, built-in fields skipped, and the panel and focus follow', async ({ app: page }) => {
    await openSection(page, 'Properties');
    const yours = list(page, 'Properties').locator('button.item');
    const names = (await yours.allInnerTexts()).map((t) => t.split('\n')[0]?.trim());
    const edit = settings(page).getByRole('region', { name: 'Edit property' });
    await expect(current(page, 'Properties')).toContainText(names[0] as string); // the first when the tab opens
    await current(page, 'Properties').focus();

    await page.keyboard.press('ArrowDown');
    await expect(current(page, 'Properties')).toContainText(names[1] as string);
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText(names[1] as string);
    await expect(current(page, 'Properties')).toBeFocused(); // so the next key works too

    for (let i = 0; i < names.length; i++) await page.keyboard.press('ArrowDown');
    await expect(current(page, 'Properties')).toContainText(names.at(-1) as string); // stops at your last: built-ins aren't selectable
    await page.keyboard.press('ArrowUp');
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText(names.at(-2) as string);

    // Deleting the selected one selects the next.
    await yours.nth(1).click();
    await edit.getByRole('button', { name: 'Delete…' }).click();
    await edit.getByRole('button', { name: `Delete ${names[1]}` }).click();
    await expect(edit.getByRole('heading', { level: 2 })).toHaveText(names[2] as string);
    await expect(current(page, 'Properties')).toContainText(names[2] as string);
  });

  test('[UI-65] [UI-74] deleting a tag selects the next one, or the previous when it was last', async ({ app: page }) => {
    await openSection(page, 'Tags');
    const panel = settings(page).getByRole('region', { name: 'Tag', exact: true });
    const remove = async (tag: string, tasks: string) => {
      await list(page, 'Tags').getByRole('button', { name: new RegExp(`^#${tag}\\b`) }).click();
      await panel.getByRole('button', { name: 'Delete…' }).click();
      await panel.getByRole('button', { name: `Delete #${tag} from ${tasks}` }).click();
      await expect(toast(page)).toContainText(`Deleted #${tag}`);
    };
    await remove('home', '1 task');
    await expect(current(page, 'Tags')).toContainText('#spike'); // not the first, #admin
    await expect(panel.getByRole('heading')).toHaveText('#spike');
    await remove('vps', '2 tasks');
    await expect(current(page, 'Tags')).toContainText('#sync');
  });

  test('[UI-58] [UI-74] after deleting a view, the next one is selected, in the panel and in the app’s state alike', async ({ app: page }) => {
    for (const title of ['Send invoice', 'Pay property tax']) {
      await pinAsView(page, title, 'Admin');
      await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Today/ }).click();
    }
    await openSection(page, 'Views');
    const panel = settings(page).getByRole('region', { name: 'View', exact: true });
    await list(page, 'Views').getByRole('button', { name: /^Send invoice/ }).click();
    await panel.getByRole('button', { name: 'Delete…' }).click();
    await panel.getByRole('button', { name: 'Delete Send invoice' }).click();
    await expect(panel.getByRole('heading', { level: 2 })).toHaveText('Pay property tax');
    const shown = await current(page, 'Views').getAttribute('data-id');
    expect(await selectedSettingsView(page)).toBe(shown);
  });

  test('[UI-63] [UI-74] restoring the Trash’s last row selects the one before it', async ({ app: page }) => {
    for (const title of ['Evolu spike', 'Send invoice']) {
      await row(page, title).click();
      await page.keyboard.press('Backspace');
      await expect(row(page, title)).toHaveCount(0);
    }
    await page.getByRole('complementary', { name: 'Views' }).getByRole('button', { name: /^Trash/ }).click();
    const trash = page.getByRole('region', { name: 'Trash' });
    const rowsOf = trash.getByRole('option');
    await expect(rowsOf).toHaveCount(3);
    await page.keyboard.press('ArrowUp'); // from nothing, ↑ selects the last row
    const last = (await rowsOf.last().locator('.task-title').innerText()).trim();
    const before = (await rowsOf.nth(1).locator('.task-title').innerText()).trim();
    await expect(rowsOf.last()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('r');
    await expect(toast(page)).toContainText(`Restored “${last}”`);
    await expect(rowsOf.filter({ hasText: before })).toHaveAttribute('aria-selected', 'true');
  });

  test('[UI-74] Esc forgets where a ⇧↓ extension began, so the next one starts at the row it moves to', async ({ app: page }) => {
    const selected = page.getByRole('treeitem', { selected: true });
    await page.getByRole('treeitem').nth(1).click();
    await page.keyboard.press('Shift+ArrowDown');
    await page.keyboard.press('Shift+ArrowDown');
    await expect(selected).toHaveCount(3);
    await page.keyboard.press('Escape');
    await expect(selected).toHaveCount(0);
    await page.keyboard.press('Shift+ArrowDown');
    await expect(selected).toHaveCount(1);
  });
});
