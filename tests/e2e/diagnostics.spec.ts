// [UI-116] Help → Diagnostics (ADR 232 decisions 1 and 8), on a wake log kept in memory as the iOS shell keeps one
// (`?wakes=memory`): it starts with a build's start and one wake that ran through.
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { WAKE_WORDS } from '../../packages/core/src/wake-log';
import { expect, openApp, test } from './support/fixtures';
import { help, settings, toast, viewsBack, shownHelpPage } from './support/landmarks';
import { pastTheSides, smallTargets } from './support/phone';
import { mod } from './support/keys';
import { openHelp, openSettings } from './support/screens';

test('[UI-116] [UI-113] Help → Diagnostics: the privacy line, Detailed timing set apart, the summary in its own place, the log newest first; Copy and Clear', async ({
  page,
  browserName,
}) => {
  // Playwright's WebKit can't be granted the clipboard; Chromium can, so it checks what was copied.
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await openApp(page, { wakeLog: true });

  // Settings → Notifications keeps its line on background wakes and shows no log.
  await openSettings(page);
  await settings(page)
    .getByRole('navigation', { name: 'Settings sections' })
    .getByRole('button', { name: 'Notifications' })
    .click();
  await expect(settings(page).getByText(WAKE_WORDS.line)).toBeVisible();
  await expect(settings(page).getByText(WAKE_WORDS.heading)).toHaveCount(0);
  await page.keyboard.press('Escape');

  await openHelp(page);
  const screen = help(page);
  const pages = screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button');
  await expect(pages).toHaveText(['Creating tasks', 'Filter syntax', 'Keyboard shortcuts', 'Diagnostics', 'About']); // [UI-117] About last
  await pages.getByText('Diagnostics', { exact: true }).click();
  await expect(shownHelpPage(screen)).toHaveText('Diagnostics');
  await expect(screen.getByText(WAKE_WORDS.privacy)).toBeVisible();
  const detailed = screen.getByRole('switch', { name: WAKE_WORDS.detailed });
  await expect(detailed).not.toBeChecked();

  const summary = screen.getByRole('region', { name: WAKE_WORDS.summary });
  await expect(summary).toContainText('Background wakes on build 1');
  const lines = screen.getByRole('region', { name: WAKE_WORDS.log }).getByRole('listitem');
  await expect(lines.filter({ hasText: `${APP_DISPLAY_NAME} build 1 started` })).toHaveCount(2); // this page's start and the fixture's
  // [UI-113] ADR 243 decisions 6 and 13: this start's times and the account's size, after its start line (in either order)
  await expect(lines.filter({ hasText: /Account: \d+ tasks? \(\d+ done\), \d+ views?/ })).toHaveCount(1);
  await expect(lines.filter({ hasText: /Start: ready [\d.]+\s+s after the page loaded \(the storage/ })).toHaveCount(1);
  await expect(lines.last()).toContainText(`${APP_DISPLAY_NAME} build 1 started`); // the fixture's, before its wake
  await expect(lines.filter({ hasText: 'Wake (refresh; the app already loaded): up to date after 0.7' })).toHaveCount(
    1,
  );
  // The switch and its note stand apart from what follows: the summary, in a place of its own.
  const note = (await screen.getByText(WAKE_WORDS.detailedNote).boundingBox())!;
  expect((await summary.boundingBox())!.y - (note.y + note.height)).toBeGreaterThanOrEqual(16);

  await detailed.click();
  await expect(detailed).toBeChecked();
  await screen.getByRole('button', { name: 'Copy', exact: true }).click();
  await expect(toast(page)).toHaveText(new RegExp(WAKE_WORDS.copied));
  if (browserName === 'chromium') {
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied.split('\n')[0]).toMatch(
      new RegExp(`^${APP_DISPLAY_NAME} Version \\d+\\.\\d+\\.\\d+ · .* · a browser · Detailed timing on · copied `), // which build, as About says it (ADR 235)
    );
    expect(copied.split('\n')[1]).toMatch(/^Background wakes on build 1/);
  }

  await screen.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(toast(page)).toHaveText(new RegExp(WAKE_WORDS.cleared));
  await expect(screen.getByText(WAKE_WORDS.none)).toBeVisible();
  await expect(summary).toHaveCount(0);
});

test('[UI-116] Copy and Clear by their keys: Mod+C while no text is selected, Mod+Backspace', async ({
  page,
  browserName,
}) => {
  if (browserName === 'chromium') await page.context().grantPermissions(['clipboard-read', 'clipboard-write']); // as above
  await openApp(page, { wakeLog: true });
  await openHelp(page);
  const screen = help(page);
  await screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'Diagnostics' }).click();
  await expect(shownHelpPage(screen)).toHaveText('Diagnostics');
  await page.keyboard.press(`${mod}+c`);
  await expect(toast(page)).toHaveText(new RegExp(WAKE_WORDS.copied));
  await page.keyboard.press(`${mod}+Backspace`);
  await expect(toast(page)).toHaveText(new RegExp(WAKE_WORDS.cleared));
  await expect(screen.getByText(WAKE_WORDS.none)).toBeVisible();
});

test('@phone [UI-116] [UI-32] [UI-86] on the phone, Help → Diagnostics follows Filter syntax (no shortcuts’ page), About after it, its controls a finger’s size and on the screen', async ({
  page,
}) => {
  await openApp(page, { wakeLog: true });
  await viewsBack(page).tap();
  await openHelp(page, 'tap');
  const pages = help(page).getByRole('navigation', { name: 'Help pages' }).getByRole('button');
  await expect(pages).toHaveText(['Creating tasks', 'Filter syntax', 'Diagnostics', 'About']); // [UI-86] no keyboard, no shortcuts' page
  await pages.getByText('Diagnostics', { exact: true }).tap();
  await expect(help(page).getByRole('region', { name: WAKE_WORDS.summary })).toBeVisible();
  const within = '[role=region][aria-label=Help]';
  expect(await pastTheSides(page, within)).toEqual([]);
  expect(await smallTargets(page, { within, scroll: true })).toEqual({ small: [], unjudged: [] });
});
