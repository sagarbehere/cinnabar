import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { UPDATE_READY } from '../../packages/core/src/updates';
import { palette } from './support/entry';
import { EMPTY_APP, expect, test, loadPage } from './support/fixtures';
import { help, sidebar } from './support/landmarks';
import { DEFAULT_PORTS } from './support/server';
import { REPO_ROOT } from '../../scripts/lib/paths';
import { tempDir, type TempDir } from '../../scripts/lib/temp-dir';
import { hangMs, within } from './support/timing';

// [UI-39] The web build launches offline after the first visit (ADR 147 decision 4); [UI-81] a new version waits for the person. Its own production build and
// preview server, since the development server has no service worker; Chromium only, once (the build takes a while).
test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'allow' });

// Beside the run's own server (E2E_PORT: verify:fast's default, the full run's own), so two runs at once don't share it.
const PORT = Number(process.env.E2E_PORT ?? DEFAULT_PORTS.e2e) + 20;
const ORIGIN = `http://localhost:${PORT}`;
let out: TempDir | undefined;
let outDir = '';
let server: ChildProcess | undefined;

test.beforeAll(async ({ browserName }) => {
  if (browserName !== 'chromium') return;
  test.setTimeout(hangMs(240_000));
  out = tempDir('web');
  outDir = out.path;
  execFileSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], {
    cwd: join(REPO_ROOT, 'apps/app'),
    stdio: 'ignore',
    env: { ...process.env, NODE_ENV: 'production' },
  });
  server = spawn('npx', ['vite', 'preview', '--outDir', outDir, '--port', String(PORT), '--strictPort'], {
    cwd: join(REPO_ROOT, 'apps/app'),
    stdio: 'ignore',
  });
  await expect
    .poll(
      () =>
        fetch(ORIGIN).then(
          (r) => r.ok,
          () => false,
        ),
      within(30_000),
    )
    .toBe(true);
});

test.afterAll(() => {
  server?.kill();
  out?.[Symbol.dispose]();
});

test('[UI-39] the web build installs as an app and launches offline after the first visit', async ({
  page,
  context,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'one build, served once: Chromium');
  await loadPage(page, `${ORIGIN}${EMPTY_APP}`);
  await expect(sidebar(page)).toBeVisible();
  await expect(page.getByRole('tree')).toBeAttached(); // a new install's list is empty: there, with no height

  // The manifest names the app by its display name, and the page has its icon and theme colours.
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await page.request.get(`${ORIGIN}/${manifestHref?.replace(/^\//, '')}`)).json()) as {
    name: string;
    short_name: string;
    display: string;
    icons: { sizes: string }[];
  };
  expect([manifest.name, manifest.short_name, manifest.display]).toEqual([
    APP_DISPLAY_NAME,
    APP_DISPLAY_NAME,
    'standalone',
  ]);
  expect(manifest.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512']);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('link[rel="icon"]')).toHaveCount(2); // the favicon, an SVG and its PNG, both served
  for (const href of await page
    .locator('link[rel="icon"]')
    .evaluateAll((links) => links.map((l) => l.getAttribute('href')))) {
    expect((await page.request.get(`${ORIGIN}${href}`)).ok(), `${href}`).toBe(true);
  }
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);

  // [UI-82] [UI-117] The build names itself in Help → About: its version, build number and short hash (ADR 235).
  // arch-exception(e2e-screen-open): the production build has no dev hooks, so no queue to wait on; the expect after it waits
  await page.keyboard.press('?');
  await help(page).getByRole('navigation', { name: 'Help pages' }).getByRole('button', { name: 'About' }).click();
  await expect(
    help(page).getByText(/^Version \d+\.\d+\.\d+ · Build \d+ \([0-9a-f]{7,}( · modified)?\)$/),
  ).toBeVisible();
  await page.keyboard.press('Escape');

  // Once the worker has cached the build, a launch with no network still opens the app.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.reload();
  await expect(sidebar(page)).toBeVisible();
  await expect(page.getByRole('tree')).toBeAttached();
  await context.setOffline(false);
});

test('[UI-81] a new version waits: the banner pushes the window down; × hides it; Reload to update runs the new one', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'one build, served once: Chromium');
  await loadPage(page, `${ORIGIN}${EMPTY_APP}`);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload(); // a launch after the first visit: the worker controls the page, so a new one waits
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  const banner = page.getByText(UPDATE_READY);
  await expect(banner).toHaveCount(0);

  // The next deploy, as the browser sees one: a worker script that differs.
  appendFileSync(join(outDir, 'sw.js'), '\n// the next version\n');
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect(banner).toBeVisible();
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.waiting?.state))).toBe(
    'installed',
  ); // it waits
  const [bannerBox, sidebarBox] = [await banner.boundingBox(), await sidebar(page).boundingBox()];
  expect(sidebarBox!.y).toBeGreaterThanOrEqual(bannerBox!.y + bannerBox!.height); // pushed down, nothing covered

  await palette(page, 'Hide the update notice');
  await expect(banner).toHaveCount(0);

  // A newer version while that one waits replaces it: Reload hands over to the newest.
  await page.evaluate(() =>
    navigator.serviceWorker
      .getRegistration()
      .then((r) => void ((window as unknown as { first: unknown }).first = r?.waiting)),
  );
  appendFileSync(join(outDir, 'sw.js'), '\n// the version after\n');
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect
    .poll(() =>
      page.evaluate(() =>
        navigator.serviceWorker
          .getRegistration()
          .then(
            (r) => r?.waiting?.state === 'installed' && r.waiting !== (window as unknown as { first: unknown }).first,
          ),
      ),
    )
    .toBe(true);

  const reloaded = page.waitForEvent('load'); // before the command: the reload may finish first
  await palette(page, 'Reload to update');
  await reloaded;
  await expect(sidebar(page)).toBeVisible();
  await expect(banner).toHaveCount(0);
  expect(
    await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.waiting ?? null)),
  ).toBeNull(); // the new one runs
});

test('[UI-81] on a first visit, which no worker controls, a new version doesn’t wait: Reload to update just reloads onto it', async ({
  page,
  browserName,
}) => {
  test.skip(browserName !== 'chromium', 'one build, served once: Chromium');
  await loadPage(page, `${ORIGIN}${EMPTY_APP}`);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull();
  appendFileSync(join(outDir, 'sw.js'), '\n// a version during the first visit\n');
  await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r?.update()));
  await expect(page.getByText(UPDATE_READY)).toBeVisible();
  const reloaded = page.waitForEvent('load');
  await palette(page, 'Reload to update');
  await reloaded;
  await expect(page.getByText(UPDATE_READY)).toHaveCount(0);
  expect(await page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true); // the new version runs the page
});
