import type { Page } from '@playwright/test';
import type { Screen } from '../../apps/app/src/screen-keys';
import { expect, test } from './support/fixtures';
import { screenTitle, sidebar, viewsBack } from './support/landmarks';
import { pastTheSides, smallTargets } from './support/phone';
import { openHelp, openTrash, openView } from './support/screens';

// [UI-32] L3 of the iPhone check: the views screen was the desktop's sidebar at the desktop's sizes (links 32px, the
// footer's icons 21px), and Help's × and tabs were small, because no phone test judged those screens. Every screen is
// judged here or names the test that judges it: the table is typed by the app's own `Screen`, so a new screen doesn't
// compile until it says how it is judged.
type Judged = { open: (page: Page) => Promise<void>; within: string } | { judgedIn: string };
const views = (page: Page) => viewsBack(page).tap();
const SCREENS = {
  views: { open: views, within: 'aside[aria-label=Views]' },
  list: { judgedIn: 'phone-list.spec.ts' },
  settings: { judgedIn: 'phone-settings.spec.ts' },
  help: {
    open: async (page) => (await views(page), await openHelp(page, 'tap')),
    within: '[role=region][aria-label=Help]',
  },
  trash: {
    open: async (page) => (await views(page), await openTrash(page, 'tap')),
    within: 'section[aria-label=Trash]',
  },
  editor: {
    open: async (page) => (await views(page), await sidebar(page).getByRole('button', { name: 'New view' }).tap()),
    within: '[role=form][aria-label="New view"]',
  },
} satisfies Record<Screen | 'views', Judged>;

for (const [name, screen] of Object.entries(SCREENS) as [string, Judged][]) {
  if ('judgedIn' in screen) continue;
  test(`@phone [UI-32] [UI-83] [UI-87] the ${name} screen’s controls are a finger’s size, and on the screen`, async ({
    app: page,
  }) => {
    await screen.open(page);
    await expect(page.locator(screen.within)).toBeVisible();
    expect(await pastTheSides(page, screen.within)).toEqual([]); // [UI-87] the view editor's side column below its filter
    expect(await smallTargets(page, { within: screen.within, scroll: true })).toEqual({ small: [], unjudged: [] });
  });
}

// [UI-60] [UI-87] [UI-59] Help on the phone is a list of its pages, as Settings is, each page a screen over it with "‹ Help",
// its text the screen's width; the quick filter's field was squeezed to a few letters and its × pushed past the bar.
test('@phone [UI-60] [UI-87] [UI-59] Help lists its pages, each opening as a screen the width of the phone; the quick filter’s field has the line to itself, its × on the screen', async ({
  app: page,
}) => {
  const width = (el: ReturnType<Page['locator']>) => el.evaluate((e) => e.getBoundingClientRect().width);
  const screenWidth = await page.evaluate(() => innerWidth);
  await SCREENS.help.open(page);
  const help = page.locator('[role=region][aria-label=Help]');
  await help.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'Creating tasks' }).tap();
  await expect(screenTitle(help)).toHaveText('Creating tasks');
  const text = help.locator('p').first();
  expect(await width(text)).toBeGreaterThan(screenWidth * 0.75);
  await help.getByRole('button', { name: 'Help', exact: true }).tap(); // "‹ Help": back to the list
  await expect(help.getByRole('navigation', { name: 'Help pages' })).toBeVisible();
  await help.getByRole('button', { name: 'Back' }).tap(); // "‹": back to the views screen it was opened from
  await openView(page, 'Today', 'tap');
  await page.getByRole('button', { name: 'View actions' }).tap();
  await page.getByRole('menuitem', { name: /Quick filter/ }).tap();
  const field = page.getByRole('textbox', { name: 'Quick filter' });
  await field.fill('invoice &');
  expect(await width(field)).toBeGreaterThan(screenWidth * 0.6);
  expect(await pastTheSides(page, '[role=search][aria-label="Quick filter"]')).toEqual([]);
});

test('@phone [UI-87] by keyboard, a Help screen that comes up takes the focus: a page at its “‹ Help”, going back the row of the page it showed', async ({
  app: page,
}) => {
  await SCREENS.help.open(page);
  const help = page.locator('[role=region][aria-label=Help]');
  const about = help.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'About' });
  await about.focus();
  await page.keyboard.press('Enter');
  await expect(help.getByRole('button', { name: 'Help', exact: true })).toBeFocused();
  await page.goBack();
  await expect(about).toBeFocused();
});
