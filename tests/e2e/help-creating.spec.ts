// [UI-71] Help → Creating tasks (ADR 041): the first page of Help.
import type { Locator } from '@playwright/test';
import { expect, test } from './support/fixtures';
import { entryOpen } from './support/entry';
import { mod } from './support/keys';
import { shownKeys } from './support/shown-keys';
import { help, screenTitle, shownHelpPage } from './support/landmarks';
import { openHelp } from './support/screens';
import { servesBuiltApp } from './support/server';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { projectLinks } from '../../scripts/lib/build-info';

test('[UI-117] [UI-82] Help → About names the build: the development server’s says so; a built app its version, build number and hash (ADR 235)', async ({
  app: page,
}) => {
  const screen = help(page);
  await openHelp(page);
  await screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'About' }).click();
  const about = screen.getByLabel('About', { exact: true });
  await expect(about.locator('.about-version')).toHaveText(
    servesBuiltApp()
      ? /^Version \d+\.\d+\.\d+ · Build \d+ \([0-9a-f]{7,}( · modified)?\)$/
      : /^Version \d+\.\d+\.\d+ · Development$/,
  );
  await expect(about.locator('.about-built')).toContainText('Evolu (MIT) · SQLite (public domain)');
});

test('[UI-117] About’s Licence, by keyboard: the licence texts bundled with the app; “‹ About” and About’s tab go back; All open-source licences lists what the app ships (ADR 235)', async ({
  app: page,
}) => {
  const screen = help(page);
  await openHelp(page);
  const tab = screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'About' });
  await tab.click();
  // the project's links, from its file, each with its address in short
  const links = screen.getByRole('navigation', { name: 'About links' }).getByRole('button');
  const { source, support, website } = projectLinks();
  const short = (url: string) => url.replace(/^https:\/\/(www\.)?/, '').replace(/\/+$/, '');
  await expect(links).toHaveText([
    'License AGPL 3.0 + exception',
    ...(source ? [`Source code ${short(source)}`] : []),
    ...(support ? [`Support ${support}`] : []),
    ...(website ? [`Website ${short(website)}`] : []),
  ]);
  await links.first().focus();
  await page.keyboard.press('Enter');
  await expect(screenTitle(screen)).toHaveText('Help'); // [UI-60] the title never changes
  await expect(screen.locator('.subpage-title')).toHaveText('License');
  const licence = screen.getByLabel('License', { exact: true });
  await expect(licence.locator('.intro')).toHaveText(
    `${APP_DISPLAY_NAME} is licensed under the GNU AGPL 3.0 with an exception: an additional permission for app stores. Its filter language is under the MIT License.`,
  );
  await expect(licence.getByRole('heading')).toHaveText([
    'GNU Affero General Public License 3.0',
    'The permission for app stores',
    'The filter language: MIT License',
  ]);
  await expect(licence).toContainText('GNU AFFERO GENERAL PUBLIC LICENSE');
  await expect(tab).toHaveAttribute('aria-current', 'page'); // under About
  await screen.getByRole('button', { name: '‹ About' }).focus(); // above the heading, by keyboard as by a click
  await page.keyboard.press('Enter');
  await expect(screen.locator('.subpage-title')).toHaveCount(0); // back on About
  await expect(tab).toHaveAttribute('aria-current', 'page');
  // ADR 235 decision 8: the list made from what the app ships
  await screen.getByRole('navigation', { name: 'Open-source licenses' }).getByRole('button').click();
  await expect(screen.locator('.subpage-title')).toHaveText('All open-source licenses');
  const all = screen.getByLabel('All open-source licenses', { exact: true });
  await expect(all.locator('.open-count')).toHaveText(/^\d+ packages, \d+ license texts\.$/);
  await expect(all.locator('.open-name', { hasText: /^vue \d/ })).toHaveCount(1);
  await tab.click(); // About's tab goes back too
  await expect(screen.locator('.subpage-title')).toHaveCount(0);
});

test('[UI-71] [UI-60] Help opens on Creating tasks at first, then on the page last shown', async ({ app: page }) => {
  const screen = help(page);
  await openHelp(page);
  await expect(shownHelpPage(screen)).toHaveText('Creating tasks');
  await expect(screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button')).toHaveText([
    'Creating tasks',
    'Filter syntax',
    'Keyboard shortcuts',
    'About',
  ]);

  const content = screen.getByLabel('Creating tasks', { exact: true });
  // The example is read live, as the entry row reads it: tinted parts and today's dates (the fixture's today is Sun 27 Sep).
  await expect(content.locator('.qe-tint')).toHaveText(['#calls', 'tomorrow', 'due next fri']);
  await expect(content.locator('.qe-summary')).toContainText(
    'Creates “Call Mom about the insurance” · Do Mon 28 Sep · Due ',
  );
  await expect(content.locator('h3')).toHaveText(['Quick entry', 'In a view', 'Values', 'Editing in the row']);
  await expect(content.locator('.vrow .kind')).toHaveText([
    'Date',
    'Duration',
    'Number',
    'Select, multi-select',
    'Text',
    'Yes / no',
    'Tag',
  ]);
  await expect(content.locator('kbd').first()).toHaveText(shownKeys('Enter')); // ⏎ on macOS ([CMD-07], ADR 102)

  // Another page, closed and opened again: Help comes back on it.
  await screen.getByRole('button', { name: 'Filter syntax' }).click();
  await page.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);
  await openHelp(page);
  await expect(shownHelpPage(screen)).toHaveText('Filter syntax');
});

test('[UI-71] ⌘K "Help" opens it too', async ({ app: page }) => {
  await page.keyboard.press(`${mod}+k`);
  await page.keyboard.type('Help');
  await page.getByRole('option', { name: /^Help/ }).first().click();
  await expect(shownHelpPage(help(page))).toHaveText('Creating tasks');
});

/** The summary's emphasised parts, in order: `ink:…` (title and values) or `tag:…`. */
const emphasisIn = (scope: Locator) =>
  scope
    .locator('.qe-summary :is(.qe-k, .qe-tag)')
    .evaluateAll((els: Element[]) =>
      els.map((e) => `${e.classList.contains('qe-tag') ? 'tag' : 'ink'}:${e.textContent ?? ''}`),
    );

test('[UI-71] the example is tinted and summarised exactly as the entry row shows the same text', async ({
  app: page,
}) => {
  const screen = help(page);
  await openHelp(page);
  const example = screen.getByLabel('Example entry');
  const sample = (await example.textContent()) ?? '';
  const tints = await example.locator('.qe-tint').allTextContents();
  const summary = (await screen.locator('.qe-summary').textContent()) ?? '';
  // The emphasis too (title and values in ink, tags in the accent), which a copy of the markup lost.
  const emphasis = await emphasisIn(screen);
  expect(tints.length).toBeGreaterThan(0);
  await page.keyboard.press('Escape');
  await expect(screen).toHaveCount(0);

  await page.keyboard.press(`${mod}+N`);
  await entryOpen(page);
  await page.keyboard.type(sample);
  await expect(page.locator('.qe-tint')).toHaveText(tints);
  await expect(page.locator('.qe-summary')).toHaveText(summary);
  expect(await emphasisIn(page.locator('body'))).toEqual(emphasis);
});

test('[UI-86] [UI-60] [UI-87] Help on its shortcuts’ page, the window narrowed to the phone’s arrangement: it shows its first page as a screen, and its list of pages has no shortcuts’ page', async ({
  app: page,
}) => {
  const screen = help(page);
  await openHelp(page, 'key'); // on Keyboard shortcuts
  await expect(shownHelpPage(screen)).toHaveText('Keyboard shortcuts');
  await page.setViewportSize({ width: 390, height: 844 }); // a phone's width: no keyboard, no shortcuts' page
  await expect(screenTitle(screen)).toHaveText('Creating tasks'); // the page as a screen, titled with its name
  await screen.getByRole('button', { name: 'Help', exact: true }).click(); // "‹ Help": its list of pages
  await expect(screen.getByRole('navigation', { name: 'Help pages' }).getByRole('button')).not.toContainText([
    'Keyboard shortcuts',
  ]);
});

test('[UI-60] the whole area under Help’s tabs scrolls: the wheel over the space beside the page scrolls it, the tabs staying put', async ({
  app: page,
}) => {
  await page.setViewportSize({ width: 1400, height: 600 }); // the page longer than the window, wider than the page
  const screen = help(page);
  await openHelp(page);
  const tabs = screen.getByRole('navigation', { name: 'Help pages' });
  await tabs.getByRole('button', { name: 'Filter syntax' }).click();
  const first = screen.locator('.page').locator('p').first();
  const before = (await first.boundingBox())!.y;
  const tabsAt = (await tabs.boundingBox())!.y;
  const box = (await screen.boundingBox())!;
  await page.mouse.move(box.x + box.width - 40, box.y + box.height - 60); // beside the page, near the window's edge
  await page.mouse.wheel(0, 400);
  await expect.poll(async () => (await first.boundingBox())!.y).toBeLessThan(before - 100);
  expect((await tabs.boundingBox())!.y).toBe(tabsAt);
});
