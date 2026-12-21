import type { Page } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { palette } from './support/entry';
import { screenTitle, settings, sidebar, viewEditor, viewsBack } from './support/landmarks';
import { pastTheSides, smallTargets } from './support/phone';
import { row } from './support/rows';
import { openSettings } from './support/screens';
import { TEXT_SIZES } from '../../packages/core/src/commands/text-size';

// [UI-87] ADR 172, D74: on the phone Settings is a stack of screens: its sections, a section, and a list's item over
// its list, "‹" at the top left of each. Back's count is the store's (`phone-history.test.ts`): this proves the wiring.

/** Settings' list of sections, as drawn on the phone. */
const sections = (page: Page) => settings(page).getByRole('navigation', { name: 'Settings sections' });
const section = (page: Page, name: string) => sections(page).getByRole('button', { name: new RegExp(`^${name}`) });
const title = (page: Page) => screenTitle(settings(page));

test('@phone [UI-87] Settings’ sections, a section and an item’s panel, one screen at a time; Back goes down them one by one, and the view editor comes back to its view', async ({
  app: page,
}) => {
  await viewsBack(page).tap();
  await openSettings(page, 'tap');
  await expect(title(page)).toHaveText('Settings');
  await expect(sections(page).getByRole('button')).toHaveText([
    /^General/,
    /^Notifications/,
    /^Views/,
    /^Properties/,
    /^Tags/,
    /^Data/,
    /^Sync/,
  ]);
  await section(page, 'Views').tap();
  await expect(title(page)).toHaveText('Views');
  const list = settings(page).getByRole('navigation', { name: 'Views', exact: true });
  const panel = settings(page).getByRole('region', { name: 'View', exact: true });
  await expect(list).toBeVisible();
  await expect(panel).toBeHidden(); // the list alone
  await list.getByRole('button', { name: 'Today' }).tap();
  await expect(panel).toBeVisible();
  await expect(list).toBeHidden(); // the panel alone, over it
  await expect(panel.getByRole('heading', { name: 'Today' })).toBeVisible();

  await panel.getByRole('button', { name: 'Edit view…' }).tap();
  await expect(viewEditor(page)).toBeVisible();
  await page.goBack(); // [UI-58] the editor, back to the view it was opened from
  await expect(panel.getByRole('heading', { name: 'Today' })).toBeVisible();

  await settings(page).getByRole('button', { name: 'Back', exact: true }).tap(); // "‹": back to Views' list
  await expect(list).toBeVisible();
  await page.goBack();
  await expect(title(page)).toHaveText('Settings');
  await settings(page).getByRole('button', { name: 'Back' }).tap();
  await expect(settings(page)).toBeHidden();
  await expect(sidebar(page)).toBeVisible(); // where Settings was opened from
});

test('@phone [UI-87] [UI-58] a sidebar group is made by the New sidebar group field; a tap on its row shows its panel, whose buttons a finger presses (ADR 173)', async ({
  app: page,
}) => {
  await viewsBack(page).tap();
  await openSettings(page, 'tap');
  await section(page, 'Views').tap();
  const list = settings(page).getByRole('navigation', { name: 'Views', exact: true });
  const groupPanel = settings(page).getByRole('region', { name: 'Sidebar group' });
  for (const name of ['Home', 'Work']) {
    await list.getByRole('textbox', { name: 'New sidebar group' }).fill(name);
    await page.keyboard.press('Enter');
    await expect(list.locator('.group-row', { hasText: name })).toHaveAttribute('aria-current', 'true'); // made and selected, the list kept
  }
  await expect(list.locator('.group-row')).toHaveText(['Home', 'Work']);
  await list.locator('.group-row', { hasText: 'Home' }).tap();
  await expect(list).toBeHidden(); // the panel alone, over its list
  await expect(groupPanel.getByRole('button', { name: 'Move sidebar group up' })).toBeDisabled(); // the first
  await groupPanel.getByRole('button', { name: 'Move sidebar group down' }).tap();
  await expect(groupPanel.getByRole('button', { name: 'Move sidebar group up' })).toBeEnabled(); // now the second
  await groupPanel.getByRole('button', { name: 'Delete sidebar group' }).tap();
  await expect(list).toBeVisible(); // [UI-74] the group went: the list again
  await expect(list.locator('.group-row')).toHaveText(['Work']);
});

test('@phone [UI-87] Esc closes Settings from any of its screens, as on the desktop; a section asked for opens at it', async ({
  app: page,
}) => {
  await palette(page, 'Rename this device');
  await expect(title(page)).toHaveText('General');
  await expect(settings(page).getByRole('textbox', { name: 'This device’s name' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  await page.keyboard.press('Meta+,');
  await section(page, 'Tags').tap();
  await settings(page).getByRole('navigation', { name: 'Tags' }).getByRole('button').first().tap();
  await expect(settings(page).getByRole('region', { name: 'Tag' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(settings(page)).toBeHidden();
  await expect(row(page, 'Send invoice')).toBeVisible();
  await page.goBack(); // no entry of Settings' left: the list goes back to the views screen
  await expect(sidebar(page)).toBeVisible();
});

// [UI-32] [UI-94] B-70: every Settings screen's controls a finger's size, at the smallest text size and the largest.
for (const size of [TEXT_SIZES.min, TEXT_SIZES.max])
  test(`@phone [UI-87] [UI-32] [UI-94] [UI-22] every Settings screen’s controls are a finger’s size and on the screen, at ${size}px`, async ({
    app: page,
  }) => {
    await palette(page, 'Text size');
    await page.keyboard.press(size === TEXT_SIZES.min ? 'Home' : 'End');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', `${size}px`);
    await page.keyboard.press('Meta+,');
    await expect(settings(page)).toBeVisible(); // judged before it came, it judged nothing (the full run's FLAKY of f675489)
    const judged = async (where: string) => {
      expect(await smallTargets(page, { within: '[role=region][aria-label=Settings]', scroll: true }), where).toEqual({
        small: [],
        unjudged: [],
      });
      // [UI-22] nothing runs past the screen's sides: a row's value and its button go under its label
      expect(await pastTheSides(page, '[role=region][aria-label=Settings]'), where).toEqual([]);
    };
    await judged('Settings');
    const names = (await sections(page).getByRole('button').allInnerTexts()).map((t) => t.replace('›', '').trim());
    for (const name of names) {
      await section(page, name).tap();
      await expect(title(page)).toHaveText(name);
      await judged(`Settings → ${name}`);
      const item = settings(page).getByRole('navigation', { name, exact: true }).locator('button.item');
      if (await item.count()) {
        // a list: its first item's panel too
        await item.first().tap();
        await expect(title(page)).toBeHidden();
        await judged(`Settings → ${name}, an item`);
        await page.goBack();
      }
      await page.goBack();
      await expect(title(page)).toHaveText('Settings');
    }
  });

test('@phone [UI-87] by keyboard, a Settings screen that comes up takes the focus: a deeper one at its “‹”, going back at what it showed (R-276)', async ({
  app: page,
}) => {
  await viewsBack(page).tap();
  await openSettings(page, 'tap');
  await section(page, 'Views').focus();
  await page.keyboard.press('Enter');
  await expect(settings(page).getByRole('button', { name: 'Back', exact: true })).toBeFocused();
  const list = settings(page).getByRole('navigation', { name: 'Views', exact: true });
  await page.keyboard.press('Tab');
  await expect(list.getByRole('textbox', { name: 'New sidebar group' })).toBeFocused(); // Tab goes on into the screen: with none of your views yet, its first control ([UI-58])
  await list.getByRole('button', { name: 'Today' }).focus();
  await page.keyboard.press('Enter');
  await expect(settings(page).getByRole('button', { name: 'Back', exact: true })).toBeFocused();
  await page.goBack();
  await expect(list.getByRole('button', { name: 'Today' })).toBeFocused(); // the item it showed
  await page.goBack();
  await expect(section(page, 'Views')).toBeFocused(); // the section it showed
});

test('@phone [UI-87] [UI-22] Rename this device… while Settings shows its sections: General comes up with the name field focused, not its “‹” (review F1 of 92fe8b0)', async ({
  app: page,
}) => {
  await page.keyboard.press('Meta+,');
  await expect(title(page)).toHaveText('Settings');
  await palette(page, 'Rename this device');
  await expect(title(page)).toHaveText('General');
  await expect(settings(page).getByRole('textbox', { name: 'This device’s name' })).toBeFocused();
});

test('@phone [UI-91] Export hands its file to the share sheet where the browser can share files', async ({
  app: page,
}) => {
  await page.evaluate(() => {
    const w = window as unknown as { sharedFiles: string[] };
    w.sharedFiles = [];
    Object.assign(navigator, {
      canShare: (data?: ShareData) => !!data?.files?.length,
      share: async (data?: ShareData) =>
        void w.sharedFiles.push(...(data?.files ?? []).map((f) => `${f.name} ${f.type}`)),
    });
  });
  await viewsBack(page).tap();
  await openSettings(page, 'tap');
  await section(page, 'Data').tap();
  await settings(page).getByRole('button', { name: 'Export all data as JSON' }).tap();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { sharedFiles: string[] }).sharedFiles))
    .toEqual([expect.stringMatching(/-export-.*\.json application\/json$/)]);
});

test('@phone [UI-87] [PROP-04] ADR 206: a built-in field tapped opens its panel as its own screen; its box a finger’s press, and Back returns to the list', async ({
  app: page,
}) => {
  await viewsBack(page).tap();
  await openSettings(page, 'tap');
  await section(page, 'Properties').tap();
  const list = settings(page).getByRole('navigation', { name: 'Properties' });
  const panel = settings(page).getByRole('region', { name: 'Built-in field' });
  await list.getByRole('button', { name: /^Due date/ }).tap();
  await expect(panel).toBeVisible();
  await expect(list).toBeHidden(); // the panel alone, over it
  await expect(panel.getByRole('heading', { name: 'Due date' })).toBeVisible();
  const inherit = panel.getByRole('checkbox', { name: 'Due date inherited by subtasks' });
  await expect(inherit).toBeChecked();
  const words = panel.locator('label', { hasText: 'Inherited by subtasks' });
  await words.tap(); // [UI-32] the box pressed through its words
  await expect(inherit).not.toBeChecked();
  await words.tap();
  await expect(inherit).toBeChecked();
  expect(await smallTargets(page, { within: '[aria-label="Built-in field"]', scroll: true })).toEqual({
    small: [],
    unjudged: [],
  });
  await settings(page).getByRole('button', { name: 'Back', exact: true }).tap(); // "‹": back to Properties' list
  await expect(list).toBeVisible();
});
