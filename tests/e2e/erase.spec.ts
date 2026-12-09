import { chromium, webkit, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { STORAGE_NAME } from '../../packages/core/src/app-info';
import { ERASE_BOX, ERASE_HELD } from '../../packages/core/src/erasing';
import { FATAL_TEXT } from '../../packages/core/src/problems';
import { ERASE_WAIT_MS } from '../../packages/ui/src/logic/timing';
import { tempDir } from '../../scripts/lib/temp-dir';
import { enterTasks, palette } from './support/entry';
import { asInANativeApp, expect, openApp, test, watchForFaults, loadPage } from './support/fixtures';
import { screenTitle, settings } from './support/landmarks';
import { row } from './support/rows';
import { joinAccount, syncThisAccount } from './support/sync';
import { START_OVER_MS, within } from './support/timing';
import { startTestRelay } from '../sync/relay';
import { openSettings } from './support/screens';

// [UI-93] [CMD-53] Erasing this device's data (ADR 176), and that the old database's files are really gone. Each test
// opens its own browser with a lasting profile: Playwright's WebKit gives its usual throwaway one no origin-private
// file system, so the database there lives in memory, with no files to check (D59, B-64). On macOS that WebKit keeps a
// lasting profile's site data in one place for every launch (`~/Library/WebKit/org.webkit.Playwright`), whatever
// profile folder it is given, so each test clears the app's data at this origin before and after, and they run one
// at a time.
test.describe.configure({ mode: 'serial' });

const PREFIX = `.${STORAGE_NAME}-`;

/** The app's databases in the origin-private file system: a directory each (`.<name>`, D57). */
const databases = (page: Page) =>
  page.evaluate(async (prefix) => {
    const names: string[] = [];
    for await (const name of (await navigator.storage.getDirectory()).keys())
      if (name.startsWith(prefix)) names.push(name);
    return names;
  }, PREFIX);

/**
 * Removes the app's data at this origin, its phrase and its databases, from a page of the origin that isn't the app
 * (none of the app's may be open): a worker that just closed may hold its files a moment longer, so a held one is
 * tried again, for as long as an erase waits.
 */
async function clearOrigin(context: BrowserContext) {
  const page = await context.newPage();
  await loadPage(page, '/icons/favicon.svg');
  await expect
    .poll(
      () =>
        page.evaluate(async (prefix) => {
          localStorage.clear();
          const root = await navigator.storage.getDirectory();
          const left: string[] = [];
          for await (const name of root.keys())
            if (name.startsWith(prefix)) await root.removeEntry(name, { recursive: true }).catch(() => left.push(name));
          return left;
        }, PREFIX),
      within(ERASE_WAIT_MS),
    )
    .toEqual([]);
  await page.close();
}

/** Runs `use` in a browser of the test's project with a profile of its own, every page watched for faults as the fixture's. */
async function ownBrowser(
  testInfo: TestInfo,
  browserName: string,
  use: (context: BrowserContext, page: () => Promise<Page>) => Promise<void>,
) {
  using profile = tempDir('erase-profile');
  const { baseURL, viewport, userAgent } = testInfo.project.use;
  const context = await (browserName === 'webkit' ? webkit : chromium).launchPersistentContext(profile.path, {
    ...(baseURL ? { baseURL } : {}),
    ...(viewport ? { viewport } : {}),
    ...(userAgent ? { userAgent } : {}),
    serviceWorkers: 'block',
  });
  const checks: (() => Promise<void>)[] = [];
  const page = async () => {
    const p = await context.newPage();
    checks.push(watchForFaults(p));
    return p;
  };
  try {
    await clearOrigin(context);
    await use(context, page);
    for (const check of checks) await check(); // before the pages close, so each page's last job is judged too
    for (const p of context.pages()) await p.close();
    await clearOrigin(context);
  } finally {
    await context.close();
  }
}

const question = (page: Page) => page.getByRole('alertdialog', { name: 'Erase this device’s data?' });

/** Opens the app on a new install and adds a task; returns the name of its database's directory. */
async function oneTask(page: Page): Promise<string> {
  await openApp(page, { empty: true });
  await enterTasks(page, ['Water the plants'], 'n');
  const [old] = await databases(page);
  expect(old).toBeDefined();
  return old!;
}

/** Erases from the palette, past the question. */
async function eraseNow(page: Page): Promise<void> {
  await palette(page, 'Erase this device');
  await question(page)
    .getByRole('button', { name: /^Erase/ })
    .click();
}

/** The window reloaded onto a new account: its built-in views, none of the old tasks; only its database is left. */
async function startedOver(page: Page, old: string): Promise<void> {
  await expect(page.getByRole('tree')).toBeFocused({ timeout: START_OVER_MS });
  await expect(row(page, 'Water the plants')).toHaveCount(0);
  await expect.poll(() => databases(page)).toEqual([expect.not.stringMatching(old)]);
}

test.describe('erasing this device’s data', () => {
  test('[UI-93] [CMD-53] Settings → Data’s Erase… asks first, then this device starts over with an empty account, and the old database’s files are gone', async ({
    browserName,
  }, testInfo) => {
    await ownBrowser(testInfo, browserName, async (_, newPage) => {
      const page = await newPage();
      const old = await oneTask(page);

      // From the palette, by keyboard: it asks, Cancel has the focus, Export first is offered (no sync here), Esc keeps everything.
      await palette(page, 'Erase this device');
      await expect(question(page)).toContainText(
        'Every task, view and setting on this device is removed, and it starts over with a new, empty account. This can’t be undone.',
      );
      await expect(question(page).getByRole('button', { name: /^Cancel/ })).toBeFocused();
      await expect(question(page).getByRole('button', { name: /^Export first/ })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(question(page)).toBeHidden();
      await expect(row(page, 'Water the plants')).toBeVisible();

      // Settings → Data's box: Erase…, then Tab from Cancel to Erase, and Enter.
      await openSettings(page, 'key');
      await settings(page)
        .getByRole('navigation', { name: 'Settings sections' })
        .getByRole('button', { name: 'Data' })
        .click();
      await expect(settings(page).getByText(ERASE_BOX.text)).toBeVisible();
      await settings(page).getByRole('button', { name: 'Erase…' }).click();
      await expect(question(page).getByRole('button', { name: /^Cancel/ })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(question(page).getByRole('button', { name: /^Erase/ })).toBeFocused();
      await page.keyboard.press('Enter');

      await startedOver(page, old);
    });
  });

  test('[CMD-53] a syncing device erased: the relay and the other devices keep the account, every task, and the old phrase joins it again', async ({
    browserName,
  }, testInfo) => {
    test.skip(
      browserName !== 'chromium',
      'Join reloads, and Playwright’s WebKit keeps nothing over a reload (sync-setup.spec.ts)',
    );
    const relay = await startTestRelay();
    const others = await chromium.launch();
    const { baseURL } = testInfo.project.use;
    /** Another device: a browser profile of its own, on a new install. */
    const device = async () => {
      const page = await (
        await others.newContext({ ...(baseURL ? { baseURL } : {}), serviceWorkers: 'block' })
      ).newPage();
      const check = watchForFaults(page);
      await openApp(page, { empty: true });
      return { page, check };
    };
    try {
      await ownBrowser(testInfo, browserName, async (_, newPage) => {
        const erased = await newPage();
        const old = await oneTask(erased);
        const phrase = await syncThisAccount(erased, relay.url);
        const kept = await device();
        await joinAccount(kept.page, phrase, relay.url);
        await expect(row(kept.page, 'Water the plants')).toBeVisible(within(30_000));

        await eraseNow(erased);
        await startedOver(erased, old);

        // the other device still holds the task, and writes to the account after the erase as before
        await enterTasks(kept.page, ['Call the bank'], 'n');
        await expect(row(kept.page, 'Water the plants')).toBeVisible();
        // a third device joining the old phrase finds both on the relay: nothing was deleted from the account
        const joined = await device();
        await joinAccount(joined.page, phrase, relay.url);
        for (const title of ['Water the plants', 'Call the bank'])
          await expect(row(joined.page, title)).toBeVisible(within(30_000));
        await expect(row(erased, 'Call the bank')).toHaveCount(0); // the erased device is another account now
        await kept.check();
        await joined.check();
      });
    } finally {
      await others.close();
      await relay.close();
    }
  });

  test('[CMD-53] [SYNC-17] in a native app’s one-tab worker (no SharedWorker) the erase ends too, on the new account (B-74)', async ({
    browserName,
  }, testInfo) => {
    await ownBrowser(testInfo, browserName, async (_, newPage) => {
      const page = await newPage();
      await asInANativeApp(page);
      const old = await oneTask(page);
      await eraseNow(page);
      await startedOver(page, old);
    });
  });

  test('[CMD-53] another window of the app lets go of the database meanwhile, and follows the erase to the new account', async ({
    browserName,
  }, testInfo) => {
    await ownBrowser(testInfo, browserName, async (_, newPage) => {
      const first = await newPage();
      const old = await oneTask(first);
      const second = await newPage();
      await openApp(second, { empty: true });
      await expect(row(second, 'Water the plants')).toBeVisible();
      await eraseNow(first);

      for (const page of [first, second]) {
        await expect(screenTitle(page)).toBeVisible(); // the new account's list, empty
        await expect(row(page, 'Water the plants')).toHaveCount(0);
      }
      await expect.poll(() => databases(second)).toEqual([expect.not.stringMatching(old)]);
    });
  });

  test('[CMD-53] [UI-73] old files still held when the wait is over erase nothing: it says so, and Reload opens the account as it was', async ({
    browserName,
  }, testInfo) => {
    await ownBrowser(testInfo, browserName, async (context, newPage) => {
      const page = await newPage();
      await openApp(page, { empty: true, eraseWait: 500 });
      await enterTasks(page, ['Water the plants'], 'n');
      const [old] = await databases(page);
      // Something of this origin that isn't the app asks for the old database's lock (Evolu's own, D57), which the app
      // holds while the database is open: it waits first in line, takes it once the app lets go, and keeps it.
      const lock = `evolu-leaderlock-${old!.slice(1)}`;
      const holder = await context.newPage();
      await loadPage(holder, '/icons/favicon.svg');
      await holder.evaluate(
        (name) =>
          void ((window as unknown as { held: Promise<void> }).held = navigator.locks.request(
            name,
            () => new Promise<void>(() => undefined),
          )),
        lock,
      );
      await expect
        .poll(() =>
          holder.evaluate(async (name) => (await navigator.locks.query()).pending?.some((l) => l.name === name), lock),
        )
        .toBe(true); // the app holds it now

      await eraseNow(page);
      const failed = page.getByRole('alert');
      await expect(failed).toContainText(FATAL_TEXT['erase-failed']);
      await expect(failed).toContainText(ERASE_HELD);
      await expect.poll(() => databases(page)).toEqual([old]); // the old one whole; the new one's files gone again

      await holder.close();
      await expect(failed.getByRole('button', { name: 'Reload' })).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(row(page, 'Water the plants')).toBeVisible();
    });
  });
});
