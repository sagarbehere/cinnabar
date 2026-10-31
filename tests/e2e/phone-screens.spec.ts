import type { Page } from '@playwright/test';
import type { Screen } from '../../apps/app/src/screen-keys';
import { expect, test } from './support/fixtures';
import { sidebar } from './support/landmarks';
import { pastTheSides, smallTargets } from './support/phone';

// [UI-32] L3 of the iPhone check: the views screen was the desktop's sidebar at the desktop's sizes (links 32px, the
// footer's icons 21px), and Help's × and tabs were small, because no phone test judged those screens. Every screen is
// judged here or names the test that judges it: the table is typed by the app's own `Screen`, so a new screen doesn't
// compile until it says how it is judged.
type Judged = { open: (page: Page) => Promise<void>; within: string } | { judgedIn: string };
const views = (page: Page) => page.getByRole('button', { name: 'Views', exact: true }).tap();
const SCREENS = {
  views: { open: views, within: 'aside[aria-label=Views]' },
  list: { judgedIn: 'phone-list.spec.ts' },
  settings: { judgedIn: 'phone-settings.spec.ts' },
  help: { open: async (page) => (await views(page), await sidebar(page).getByRole('button', { name: 'Help' }).tap()), within: '[role=region][aria-label=Help]' },
  trash: { open: async (page) => (await views(page), await sidebar(page).getByRole('button', { name: /^Trash/ }).tap()), within: 'section[aria-label=Trash]' },
  editor: { open: async (page) => (await views(page), await sidebar(page).getByRole('button', { name: 'New view' }).tap()), within: '[role=form][aria-label="New view"]' },
} satisfies Record<Screen | 'views', Judged>;

for (const [name, screen] of Object.entries(SCREENS) as [string, Judged][]) {
  if ('judgedIn' in screen) continue;
  test(`@phone [UI-32] [UI-83] [UI-87] the ${name} screen’s controls are a finger’s size, and on the screen`, async ({ app: page }) => {
    await screen.open(page);
    await expect(page.locator(screen.within)).toBeVisible();
    expect(await pastTheSides(page, screen.within)).toEqual([]); // [UI-87] the view editor's side column below its filter
    expect(await smallTargets(page, { within: screen.within, scroll: true })).toEqual({ small: [], unjudged: [] });
  });
}
