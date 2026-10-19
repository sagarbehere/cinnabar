import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { EMPTY_APP, expect, test } from './support/fixtures';
import { sidebar } from './support/landmarks';

// [UI-39] The web build launches offline after the first visit (ADR 147 decision 4). Its own production build and
// preview server, since the development server has no service worker; Chromium only, once (the build takes a while).
test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'allow' });

// Beside the run's own server (E2E_PORT: verify:fast's 1420, the full run's 1520), so two runs at once don't share it.
const PORT = Number(process.env.E2E_PORT ?? 1420) + 20;
const ORIGIN = `http://localhost:${PORT}`;
let outDir = '';
let server: ChildProcess | undefined;

test.beforeAll(async ({ browserName }) => {
  if (browserName !== 'chromium') return;
  test.setTimeout(240_000);
  outDir = mkdtempSync(join(tmpdir(), 'cinnabar-web-'));
  execFileSync('npx', ['vite', 'build', '--outDir', outDir, '--emptyOutDir'], { cwd: 'apps/app', stdio: 'ignore', env: { ...process.env, NODE_ENV: 'production' } });
  server = spawn('npx', ['vite', 'preview', '--outDir', outDir, '--port', String(PORT), '--strictPort'], { cwd: 'apps/app', stdio: 'ignore' });
  await expect.poll(() => fetch(ORIGIN).then((r) => r.ok, () => false), { timeout: 30_000 }).toBe(true);
});

test.afterAll(() => {
  server?.kill();
  if (outDir) rmSync(outDir, { recursive: true, force: true });
});

test('[UI-39] the web build installs as an app and launches offline after the first visit', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'one build, served once: Chromium');
  await page.goto(`${ORIGIN}${EMPTY_APP}`);
  await expect(sidebar(page)).toBeVisible();
  await expect(page.getByRole('tree')).toBeAttached(); // a new install's list is empty: there, with no height

  // The manifest names the app by its display name, and the page has its icon and theme colours.
  const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
  const manifest = (await (await page.request.get(`${ORIGIN}/${manifestHref?.replace(/^\//, '')}`)).json()) as { name: string; short_name: string; display: string; icons: { sizes: string }[] };
  expect([manifest.name, manifest.short_name, manifest.display]).toEqual([APP_DISPLAY_NAME, APP_DISPLAY_NAME, 'standalone']);
  expect(manifest.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512']);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1);
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);

  // Once the worker has cached the build, a launch with no network still opens the app.
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await context.setOffline(true);
  await page.reload();
  await expect(sidebar(page)).toBeVisible();
  await expect(page.getByRole('tree')).toBeAttached();
  await context.setOffline(false);
});
