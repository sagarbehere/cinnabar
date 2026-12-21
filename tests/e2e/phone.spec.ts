import { expect, openApp, test } from './support/fixtures';
import { smallTargets } from './support/phone';
import { row, taskPane } from './support/rows';
import { screenTitle, settings, sidebar, viewsBack } from './support/landmarks';
import { openSyncSetup } from './support/sync';
import { palette } from './support/entry';
import { openView } from './support/screens';

// ADR 174: the phone project's smoke test, at an iPhone's size with touch. It grows with the phone's screens ([UI-24]–[UI-27], [UI-83]–[UI-91]).
test('@phone [UI-84] the app opens at a phone’s size, and a tap on a row opens its task’s screen', async ({
  app: page,
}) => {
  expect(page.viewportSize()?.width).toBeLessThan(600);
  await row(page, 'Send invoice').tap();
  await expect(taskPane(page).getByRole('textbox', { name: 'Title' })).toHaveValue('Send invoice');
});

// [UI-83] [UI-24] ADR 172: the stack's base. The app opens on the last view's list; "‹" shows the views screen, full
// screen, the list under it; a tap on a view goes forward to its list. The desktop is the other projects'.
test('@phone [UI-83] [UI-24] the views screen and a view’s list, one at a time: ‹ goes back, a view goes forward', async ({
  app: page,
}) => {
  const views = sidebar(page);
  await expect(screenTitle(page)).toBeVisible();
  await expect(views).toBeHidden(); // the list on top
  await viewsBack(page).tap();
  await expect(views).toBeVisible();
  await expect(screenTitle(page)).toBeHidden();
  const box = await views.boundingBox();
  expect(box?.width).toBe(page.viewportSize()?.width); // full screen
  await openView(page, 'Anytime', 'tap');
  await expect(screenTitle(page)).toHaveText('Anytime');
  await expect(views).toBeHidden();
  await expect(page.getByRole('tree')).toBeFocused(); // its keys go to the list
  // R-262: the same view again, so nothing but the views screen giving way brings the list back: it takes the keys too
  await viewsBack(page).tap();
  await openView(page, 'Anytime', 'tap');
  await expect(views).toBeHidden();
  await expect(page.getByRole('tree')).toBeFocused();
});

// [UI-87] [UI-84] ADR 172 decision 3: Back through the browser's own history, as iOS's edge swipe goes back; a task's
// screen's "‹" goes the same way. Each case of the count is the store's (`phone-history.test.ts`): this proves the wiring.
test('@phone [UI-87] [UI-84] the browser’s back closes a task’s screen, then the list for the views screen; “‹” goes back the same way', async ({
  app: page,
}) => {
  const details = taskPane(page);
  await row(page, 'Send invoice').tap(); // [UI-84] a tap opens its screen
  await details.getByRole('button', { name: 'Back' }).tap();
  await expect(details).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  await page.keyboard.press('Space'); // the row is still selected
  await expect(details).toBeVisible();
  await details.getByRole('button', { name: 'Task actions' }).tap(); // [UI-84] its "⋯"
  const menu = page.getByRole('menu', { name: 'Task actions' });
  await expect(menu.getByRole('menuitem')).toHaveText([/New subtask/, /Move to/, /Copy link/, /Delete task/]); // [CMD-64]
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

// [UI-24] ADR 172 decision 4, ADR 193, [UI-118] ADR 237: the phone's sizes, measured as drawn at the default text size, 17px
// ([UI-94]): a row at least 52px tall, 16px a level, a view's name in its bar as Title 2 (26px); and ADR 264, a screen's
// title (Settings') in the same bar: beside its "‹" and the sidebar's icon for it, as Title 2 too.
test('@phone [UI-24] [UI-94] [UI-118] the phone’s sizes: rows, the indent, a view’s name and a screen’s title in its bar, at the default text size', async ({
  app: page,
}) => {
  const indent = await page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--indent').trim(),
  );
  const name = await screenTitle(page).evaluate((el) => getComputedStyle(el).fontSize);
  const box = await row(page, 'Send invoice').boundingBox();
  expect(box?.height).toBeGreaterThanOrEqual(52);
  await page.keyboard.press('Meta+,'); // Settings: a screen's title, drawn
  const title = screenTitle(settings(page));
  const screen = await title.evaluate((el) => getComputedStyle(el).fontSize);
  expect([indent, name, screen]).toEqual(['16px', '26px', '26px']);
  const back = await settings(page).getByRole('button', { name: 'Back', exact: true }).boundingBox();
  const text = await title.boundingBox();
  expect(back && text && text.y >= back.y && text.y + text.height <= back.y + back.height, 'the title beside “‹”').toBe(
    true,
  );
  await expect(settings(page).locator('.phone-head .glyph [data-icon]')).toHaveAttribute('data-icon', 'settings');
});

// [UI-32] Text in a field is at least 16px on the phone, or iOS zooms in when the field takes the focus, and a field is
// at least 44px tall, a finger's press (R-267, `--press-min`): every field of a task's screen, the entry row, the quick
// filter, the palette, Settings, the view editor and Join's page, as drawn; at the default text size and at the
// smallest, 14px, where a field's step is under the floor (R-260).
for (const smallest of [false, true])
  test(`@phone [UI-32] [UI-94] no field’s text is under 16px, and no field under 44px tall${smallest ? ', at the smallest text size' : ''}`, async ({
    app: page,
  }) => {
    if (smallest) {
      await palette(page, 'Text size');
      await page.keyboard.press('Home');
      await page.keyboard.press('Enter');
      await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', '14px'); // a title follows the setting: the floor is a field's only
      expect(
        (await row(page, 'Send invoice').boundingBox())?.height,
        'a row is never under 44px (R-259)',
      ).toBeGreaterThanOrEqual(44);
    }
    const small: string[] = [];
    const short: string[] = [];
    // the fields that take text, where iOS zooms; a checkbox, a radio or a slider takes none (review F2 of 7be17da)
    const typed = 'input:not([type=checkbox], [type=radio], [type=range]), textarea, select';
    const fields = page.locator(typed);
    const measure = async (where: string, before: number) => {
      await expect.poll(() => fields.count(), where).toBeGreaterThan(before); // what opened has drawn its fields (review F1 of 7be17da)
      const sizes = await page.evaluate(
        (selector) =>
          [...document.querySelectorAll(selector)]
            .filter((el) => el.getBoundingClientRect().width > 0)
            .map((el) => ({
              el: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`,
              px: parseFloat(getComputedStyle(el).fontSize),
              tall: el.getBoundingClientRect().height,
            })),
        typed,
      );
      small.push(...sizes.filter((s) => s.px < 16).map((s) => `${where}: ${s.el} ${s.px}px`));
      short.push(...sizes.filter((s) => s.tall < 44 - 0.5).map((s) => `${where}: ${s.el} ${s.tall}px tall`));
    };
    await row(page, 'Send invoice').tap(); // [UI-84] a tap opens its screen
    await measure('a task’s screen', 0);
    await page.keyboard.press('Escape');
    for (const [key, where] of [
      ['n', 'the entry row'],
      ['f', 'the quick filter'],
      ['Meta+k', 'the palette'],
      ['/', 'the view editor'],
    ] as const) {
      await expect(fields).toHaveCount(0); // the list alone, before each
      await page.keyboard.press(key);
      await measure(where, 0);
      await page.keyboard.press('Escape');
    }
    // Settings: every section on its list ([UI-87]), and in a section that is a list, its first item's panel, so a field
    // drawn only for a selection (a property's name, a tag's) is measured too (review F2 of fecbbfb)
    await page.keyboard.press('Meta+,');
    const sections = settings(page).getByRole('navigation', { name: 'Settings sections' }).getByRole('button');
    for (const name of (await sections.allInnerTexts()).map((t) => t.replace('›', '').trim())) {
      await sections.filter({ hasText: name }).tap();
      await expect(screenTitle(settings(page))).toHaveText(name); // the section drawn (review F3 of 27fb36e)
      const item = settings(page).getByRole('navigation', { name, exact: true }).locator('button.item');
      if (await item.count()) {
        await item.first().tap();
        await expect(screenTitle(settings(page))).toBeHidden(); // its panel, its fields drawn
        await measure(`Settings → ${name}, an item`, -1);
        await page.goBack();
      } else await measure(`Settings → ${name}`, -1);
      await page.goBack();
      await expect(sections.first()).toBeVisible();
    }
    await page.keyboard.press('Escape');
    await openSyncSetup(page);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter'); // Join an account: the phrase's field (review F1 of ec9885f)
    await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Recovery phrase' })).toBeFocused();
    await measure('Join', 0);
    expect(small).toEqual([]);
    expect(short).toEqual([]);
  });

// [UI-94] ADR 184 decision 7: at the largest text size, 24px, the phone's screens still fit their width: nothing scrolls sideways.
test('@phone [UI-94] [UI-87] at 24px the views screen, a view’s list and a task’s screen fit the phone’s width; Back closes the panel alone', async ({
  app: page,
}) => {
  await palette(page, 'Text size');
  const panel = page.getByRole('dialog', { name: 'Text size' });
  await page.keyboard.press('End');
  await page.goBack(); // as iOS's edge swipe: the panel, not the list under it (review F4 of 9bd4345)
  await expect(panel).toBeHidden();
  await expect(screenTitle(page)).toBeVisible();
  const fits = () => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
  await expect(row(page, 'Send invoice').locator('.title')).toHaveCSS('font-size', '24px');
  expect(await fits(), 'the list').toBe(true);
  await row(page, 'Send invoice').tap(); // [UI-84] a tap opens its screen
  await expect(taskPane(page)).toBeVisible();
  expect(await fits(), 'a task’s screen').toBe(true);
  await page.goBack();
  await viewsBack(page).tap();
  await expect(sidebar(page)).toBeVisible();
  expect(await fits(), 'the views screen').toBe(true);
});

// [UI-23] [UI-32] review F2 of e90deee: on an empty account that doesn't sync, the list's join hint; its link a finger's press.
test('@phone [UI-23] [UI-32] the join hint’s link to Settings → Sync is a finger’s press', async ({ page }) => {
  await openApp(page, { empty: true });
  const hint = page.locator('.join-hint');
  await expect(hint.getByRole('button', { name: 'Settings → Sync' })).toBeVisible();
  expect(await smallTargets(page, { within: '.join-hint', scroll: true })).toEqual({ small: [], unjudged: [] });
});
