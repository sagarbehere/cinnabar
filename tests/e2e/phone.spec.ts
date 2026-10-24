import { expect, test } from './support/fixtures';
import { row } from './support/rows';
import { screenTitle, settings, sidebar } from './support/landmarks';
import { openSyncSetup } from './support/sync';
import { palette } from './support/entry';

// ADR 174: the phone project's smoke test, at an iPhone's size with touch. It grows with the phone's screens ([UI-24]–[UI-27], [UI-83]–[UI-91]).
test('@phone the app opens at a phone’s size, and a tap reaches a row', async ({ app: page }) => {
  expect(page.viewportSize()?.width).toBeLessThan(600);
  await row(page, 'Send invoice').tap();
  await expect(page.locator('.row.selected', { hasText: 'Send invoice' })).toBeVisible();
});

// [UI-83] [UI-24] ADR 172: the stack's base. The app opens on the last view's list; "‹ Views" shows the views screen, full
// screen, the list under it; a tap on a view goes forward to its list. The desktop is the other projects'.
test('@phone [UI-83] [UI-24] the views screen and a view’s list, one at a time: ‹ Views goes back, a view goes forward', async ({ app: page }) => {
  const views = sidebar(page);
  await expect(screenTitle(page)).toBeVisible();
  await expect(views).toBeHidden(); // the list on top
  await page.getByRole('button', { name: /Views/ }).first().tap();
  await expect(views).toBeVisible();
  await expect(screenTitle(page)).toBeHidden();
  const box = await views.boundingBox();
  expect(box?.width).toBe(page.viewportSize()?.width); // full screen
  await views.getByRole('button', { name: /^Anytime/ }).tap();
  await expect(screenTitle(page)).toHaveText('Anytime');
  await expect(views).toBeHidden();
  await expect(page.getByRole('tree')).toBeFocused(); // its keys go to the list
  // R-262: the same view again, so nothing but the views screen giving way brings the list back: it takes the keys too
  await page.getByRole('button', { name: /Views/ }).first().tap();
  await views.getByRole('button', { name: /^Anytime/ }).tap();
  await expect(views).toBeHidden();
  await expect(page.getByRole('tree')).toBeFocused();
});

// [UI-87] [UI-84] ADR 172 decision 3: Back through the browser's own history, as iOS's edge swipe goes back; a task's
// screen's "‹" goes the same way. Each case of the count is the store's (`phone-history.test.ts`): this proves the wiring.
test('@phone [UI-87] [UI-84] the browser’s back closes a task’s screen, then the list for the views screen; “‹” goes back the same way', async ({ app: page }) => {
  const details = page.getByRole('complementary', { name: 'Task details' });
  await row(page, 'Send invoice').tap();
  await page.keyboard.press('Space');
  await details.getByRole('button', { name: 'Back' }).tap();
  await expect(details).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  await page.keyboard.press('Space'); // the row is still selected
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Task actions' }).tap(); // [UI-84] its "⋯"
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await expect(menu.getByRole('menuitem')).toHaveText([/New subtask/, /Move to/, /Delete task/]);
  await page.goBack(); // the menu first
  await expect(menu).toBeHidden();
  await expect(details).toBeVisible();
  await page.goBack();
  await expect(details).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  await page.goBack();
  await expect(sidebar(page)).toBeVisible();
  await expect(screenTitle(page)).toBeHidden();
});

// [UI-24] ADR 172 decision 4: the phone's sizes, measured as drawn at the default text size, 17px ([UI-94]): 46px, 16px
// and 36px at a 15px title, scaled to a row at least 52px tall, 18px a level, the title at 41px.
test('@phone [UI-24] [UI-94] the phone’s sizes: rows, the indent and the title, at the default text size', async ({ app: page }) => {
  const indent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--indent').trim());
  const title = await screenTitle(page).evaluate((el) => getComputedStyle(el).fontSize);
  expect([indent, title]).toEqual(['18px', '41px']);
  const box = await row(page, 'Send invoice').boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(52);
});

// [UI-32] Text in a field is at least 16px on the phone, or iOS zooms in when the field takes the focus: every field of
// a task's screen, the entry row, the quick filter, the palette, Settings, the view editor and Join's page, as drawn;
// at the default text size and at the smallest, 13px, where a field's step is under the floor (R-260).
for (const smallest of [false, true]) test(`@phone [UI-32] [UI-94] no field’s text is under 16px${smallest ? ', at the smallest text size' : ''}`, async ({ app: page }) => {
  if (smallest) {
    await palette(page, 'Text size');
    await page.keyboard.press('Home');
    await page.keyboard.press('Enter');
    await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', '13px'); // a title follows the setting: the floor is a field's only
    expect((await row(page, 'Send invoice').boundingBox())?.height, 'a row is never under 44px (R-259)').toBeGreaterThanOrEqual(44);
  }
  const small: string[] = [];
  // the fields that take text, where iOS zooms; a checkbox, a radio or a slider takes none (review F2 of 7be17da)
  const typed = 'input:not([type=checkbox], [type=radio], [type=range]), textarea, select';
  const fields = page.locator(typed);
  const measure = async (where: string, before: number) => {
    await expect.poll(() => fields.count(), where).toBeGreaterThan(before); // what opened has drawn its fields (review F1 of 7be17da)
    const sizes = await page.evaluate((selector) => [...document.querySelectorAll(selector)].filter((el) => el.getBoundingClientRect().width > 0).map((el) => ({ el: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`, px: parseFloat(getComputedStyle(el).fontSize) })), typed);
    small.push(...sizes.filter((s) => s.px < 16).map((s) => `${where}: ${s.el} ${s.px}px`));
  };
  await row(page, 'Send invoice').tap();
  await page.keyboard.press('Space');
  await measure('a task’s screen', 0);
  await page.keyboard.press('Escape');
  for (const [key, where] of [['n', 'the entry row'], ['f', 'the quick filter'], ['Meta+k', 'the palette'], ['/', 'the view editor']] as const) {
    await expect(fields).toHaveCount(0); // the list alone, before each
    await page.keyboard.press(key);
    await measure(where, 0);
    await page.keyboard.press('Escape');
  }
  // Settings: every section its tabs offer, each with its list's first item selected, so a field drawn only for a
  // selection (a property's name, a tag's) is measured too (review F2 of fecbbfb)
  await page.keyboard.press('Meta+,');
  const tabs = settings(page).getByRole('navigation', { name: 'Settings sections' }).getByRole('button');
  for (const tab of await tabs.allTextContents()) {
    await tabs.filter({ hasText: tab }).click();
    await expect(tabs.filter({ hasText: tab })).toHaveAttribute('aria-current', 'page'); // the section drawn, its list with it (review F3 of 27fb36e)
    await page.keyboard.press('ArrowDown'); // [UI-74] a section's list selects its first item; elsewhere it does nothing
    const list = settings(page).getByRole('navigation', { name: tab.trim(), exact: true });
    if (await list.count()) await expect(list.locator('[aria-current="true"]')).toHaveCount(1); // its fields drawn (review note of da7ba79)
    await measure(`Settings → ${tab.trim()}`, -1);
  }
  await page.keyboard.press('Escape');
  await openSyncSetup(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter'); // Join an account: the phrase's field (review F1 of ec9885f)
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
  await measure('Join', 0);
  expect(small).toEqual([]);
});

// [UI-94] ADR 184 decision 7: at the largest text size, 24px, the phone's screens still fit their width: nothing scrolls sideways.
test('@phone [UI-94] [UI-87] at 24px the views screen, a view’s list and a task’s screen fit the phone’s width; Back closes the panel alone', async ({ app: page }) => {
  await palette(page, 'Text size');
  const panel = page.getByRole('dialog', { name: 'Text size' });
  await page.keyboard.press('End');
  await page.goBack(); // as iOS's edge swipe: the panel, not the list under it (review F4 of 9bd4345)
  await expect(panel).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', '24px');
  expect(await fits(), 'the list').toBe(true);
  await row(page, 'Send invoice').tap();
  await page.keyboard.press('Space');
  await expect(page.getByRole('complementary', { name: 'Task details' })).toBeVisible();
  expect(await fits(), 'a task’s screen').toBe(true);
  await page.goBack();
  await page.getByRole('button', { name: /Views/ }).first().tap();
  await expect(sidebar(page)).toBeVisible();
  expect(await fits(), 'the views screen').toBe(true);
});

// [UI-32] R-267: a task's screen's fields (the flag, a property's value, the notes) are a finger's height on the phone,
// at the smallest text size too: `.form-control` and `--press-min` (review F1 of 0c2b3e1).
test('@phone [UI-32] [UI-84] a task’s screen’s fields are at least 44px tall, at the smallest text size', async ({ app: page }) => {
  await palette(page, 'Text size');
  await page.keyboard.press('Home');
  await page.keyboard.press('Enter');
  await row(page, 'Send invoice').tap();
  await page.keyboard.press('Space');
  const details = page.getByRole('complementary', { name: 'Task details' });
  await expect(details).toBeVisible();
  const fields = details.locator('select, input:not([type=checkbox], [type=radio], [type=range])');
  await expect(fields.first()).toBeVisible();
  const short = await fields.evaluateAll((els) => els.filter((el) => el.getBoundingClientRect().height > 0 && el.getBoundingClientRect().height < 44 - 0.5).map((el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} ${el.getBoundingClientRect().height}px`));
  expect(short).toEqual([]);
});
