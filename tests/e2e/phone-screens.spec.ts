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
// [UI-87] ADR 172 decision 3: each screen over another has its way back in sight as it opens (`back`, the control's name):
// the Trash had none, its header the desktop's (the owner's iPhone, 2026-12-18), so a swipe was the only way back.
type Judged =
  { open: (page: Page) => Promise<void>; within: string; back: 'Back' | 'Cancel' | null } | { judgedIn: string };
const views = (page: Page) => viewsBack(page).tap();
const SCREENS = {
  views: { open: views, within: 'aside[aria-label=Views]', back: null }, // the bottom of the stack
  list: { judgedIn: 'phone-list.spec.ts' },
  settings: { judgedIn: 'phone-settings.spec.ts' },
  help: {
    open: async (page) => (await views(page), await openHelp(page, 'tap')),
    within: '[role=region][aria-label=Help]',
    back: 'Back',
  },
  trash: {
    open: async (page) => (await views(page), await openTrash(page, 'tap')),
    within: 'section[aria-label=Trash]',
    back: 'Back',
  },
  editor: {
    open: async (page) => (await views(page), await sidebar(page).getByRole('button', { name: 'New view' }).tap()),
    within: '[role=form][aria-label="New view"]',
    back: 'Cancel',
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
    if (screen.back)
      await expect(
        page.locator(screen.within).getByRole('button', { name: screen.back, exact: true }),
      ).toBeInViewport();
  });
}

// [UI-60] [UI-87] [UI-59] Help on the phone is a list of its pages, as Settings is, each page a screen over it with "‹" back to it,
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
  await help.getByRole('button', { name: 'Back', exact: true }).tap(); // "‹": back to the list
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

test('@phone [UI-87] by keyboard, a Help screen that comes up takes the focus: a page at its “‹”, going back the row of the page it showed', async ({
  app: page,
}) => {
  await SCREENS.help.open(page);
  const help = page.locator('[role=region][aria-label=Help]');
  const about = help.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'About' });
  await about.focus();
  await page.keyboard.press('Enter');
  await expect(help.getByRole('button', { name: 'Back', exact: true })).toBeFocused();
  await page.goBack();
  await expect(about).toBeFocused();
});

// [UI-63] [UI-87] The Trash on the phone has a view's bar: its "‹" goes back to the screen it was opened over, as a swipe does.
test('@phone [UI-63] [UI-87] the Trash’s “‹” goes back to the views screen it was opened from; its count starts under its title', async ({
  app: page,
}) => {
  await SCREENS.trash.open(page);
  const trash = page.locator(SCREENS.trash.within);
  await expect(screenTitle(trash)).toHaveText('Trash');
  // ADR 264 decision 5: its count starts under "Trash", as a view's date and count line starts under the view's name
  const [title, count] = await Promise.all([
    screenTitle(trash).boundingBox(),
    trash.getByText(/^\d+ items?$/).boundingBox(),
  ]);
  if (!title || !count) throw new Error('the Trash’s title or count is not drawn');
  expect(Math.abs(count.x - title.x), 'the count starts where the title starts').toBeLessThan(1);
  expect(count.y, 'the count is under the title').toBeGreaterThanOrEqual(title.y + title.height - 1);
  await trash.getByRole('button', { name: 'Back', exact: true }).tap();
  await expect(trash).toHaveCount(0);
  await expect(page.locator(SCREENS.views.within)).toBeInViewport();
});
