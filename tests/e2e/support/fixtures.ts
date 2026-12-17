// The end-to-end test fixture and how a test opens the app (ADR 058: every spec loads this module).
import { expect, test as playwright, type Page, type Response } from '@playwright/test';
import {
  CEILING_LOG,
  DEV_HOOK_FAULT,
  ERROR_LOG,
  FAULT_LOG,
  JUDGED_AFTER_FRAMES,
} from '../../../apps/app/src/fault-log';
import { FIXTURE_TODAY } from '../../../packages/filter/src/testing';
import { queueIdle } from './queue';

/** B-101: a test that judges ADR 186's ceilings itself (the sweep, which excuses some steps by name) names this annotation. */
export const CEILINGS_JUDGED_HERE = 'ceilings judged here';

/**
 * [UI-73] A storage fault the app reports (a queued job that never finished, a write that failed), or any other error
 * storage reports (a sync's, another window's: no banner, ADR 052), fails the test, unless the dev hook raised it on purpose: a test that passes while the banner shows hid a hung refresh once.
 * ADR 186 decision 2: so does a queued job over its ceilings (`job-ceilings.ts`), as a fault: a scan or a query per task, or rows drawn for a whole list.
 * [SYNC-22] So does anything the Content-Security-Policy refused: the browsers word it differently, but both name it.
 * Watches from now; the function returned fails the test on what it saw, the ceilings unless the test judges them itself (B-101). Every page's fixture runs it; a page a
 * test opens itself (the chaos test's second browser) runs it too. On a page still open it first waits `JUDGED_AFTER_FRAMES`
 * frames, as a job's cost is judged that many frames after it ends (`jobCosts`): else the test's last job would go unjudged.
 */
export function watchForFaults(page: Page, ceilingsJudgedHere: () => boolean = () => false): () => Promise<void> {
  const faults: string[] = [];
  const refused: string[] = [];
  const over: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' && m.text().startsWith(CEILING_LOG)) over.push(m.text());
    if (
      m.type() === 'error' &&
      [FAULT_LOG, ERROR_LOG].some((log) => m.text().startsWith(log)) &&
      !m.text().includes(DEV_HOOK_FAULT)
    )
      faults.push(m.text());
    if (m.text().includes('Content Security Policy')) refused.push(m.text());
  });
  return async () => {
    if (!page.isClosed()) await judgedFrames(page);
    expect(faults, 'the app reported a storage fault (the [UI-73] banner) or a storage or sync error').toEqual([]);
    expect(refused, 'the Content-Security-Policy refused something ([SYNC-22])').toEqual([]);
    if (!ceilingsJudgedHere())
      expect(
        over,
        'a queued job made more storage queries, or drew more rows after it, than any job may (ADR 186)',
      ).toEqual([]);
  };
}

/** Resolves once the page has drawn as many more frames as a job's rows are counted for after it (`JUDGED_AFTER_FRAMES`). */
const judgedFrames = (page: Page) =>
  page.evaluate(
    (frames) =>
      new Promise<void>((drawn) => {
        const after = (n: number): void => (n === 0 ? drawn() : void requestAnimationFrame(() => after(n - 1)));
        after(frames);
      }),
    JUDGED_AFTER_FRAMES,
  );

/** Every test's page fails the test on what `watchForFaults` saw. */
const base = playwright.extend<{ page: Page }>({
  page: async ({ page }, use, testInfo) => {
    const checkPage = watchForFaults(page, () => testInfo.annotations.some((a) => a.type === CEILINGS_JUDGED_HERE));
    await use(page);
    await checkPage();
  },
});

export const APP = `/?seed=fixture&today=${FIXTURE_TODAY}`;
/** A new install: no seed, so only what the app makes for itself (the fixture's date still). */
export const EMPTY_APP = `/?today=${FIXTURE_TODAY}`;
/** The fixture on the app's own clock (no `?today=`), for a test that drives the time with Playwright's clock ([DATA-03]). */
export const APP_OWN_CLOCK = '/?seed=fixture';

/**
 * A page load, tried once more when WebKit cancels it before it starts ("Provisional navigation canceled", spelled as
 * WebKit spells it): seen at a test's first load under a busy full run, before any app code ran. Any other failure is
 * the test's.
 */
export async function loadPage(page: Page, url: string): Promise<Response | null> {
  try {
    return await page.goto(url);
  } catch (e) {
    if (!/Provisio\w* navigation canceled/.test(String(e))) throw e;
    return page.goto(url);
  }
}

/** Opens the app at `url` and waits until it has started: the list's first row drawn, and the jobs the start queues after it done (ADR 181; R-106: the one opener). */
export async function goToApp(page: Page, url: string = APP): Promise<void> {
  await loadPage(page, url);
  await expect(page.getByRole('treeitem').first()).toBeVisible();
  await queueIdle(page); // the counts and the repairs: a field a key opens meanwhile drops what is typed before it ([CMD-28], B-58)
}

/**
 * The dev hooks that shorten a wait (`?linger=`, `?dblclick=`, `?lostGrace=`, `?eraseWait=`), in milliseconds; and
 * `wakeLog`, a wake log kept in memory as the iOS shell keeps one (`?wakes=memory`, [UI-116]).
 */
export interface AppHooks {
  linger?: number;
  dblclick?: number;
  lostGrace?: number;
  eraseWait?: number;
  wakeLog?: boolean;
}

/**
 * The app with the fixture (`empty`: a new install's, `EMPTY_APP`) and, for tests that wait for them, shorter waits:
 * `linger`, the countdowns (`?linger=`); `dblclick`, the wait for a second click (`?dblclick=`); `lostGrace`, how long a
 * lost connection reads as syncing (`?lostGrace=`); `eraseWait`, how long an erase waits for the old database (`?eraseWait=`).
 * The one way to put the dev hooks in the URL (R-193).
 */
export async function openApp(page: Page, o: AppHooks & { empty?: boolean } = {}): Promise<void> {
  const hooks = (
    [
      ['linger', o.linger],
      ['dblclick', o.dblclick],
      ['lostGrace', o.lostGrace],
      ['eraseWait', o.eraseWait],
    ] as const
  )
    .filter(([, ms]) => ms)
    .map(([name, ms]) => `&${name}=${ms}`)
    .join('')
    .concat(o.wakeLog ? '&wakes=memory' : '');
  if (!o.empty) return goToApp(page, `${APP}${hooks}`);
  await loadPage(page, `${EMPTY_APP}${hooks}`);
  await expect(page.getByRole('tree')).toBeFocused(); // the list has the keys
  await queueIdle(page); // and the jobs after the start are done, as `goToApp`'s
}

/**
 * [SYNC-17] Loads the page as a native app runs it: without SharedWorker (`prepareEvoluPlatform`), so Evolu uses its
 * one-tab fallback, which no browser here needs. Before the page's first script, so before `openApp`.
 */
export async function asInANativeApp(page: Page): Promise<void> {
  await page.addInitScript(() => void delete (window as { SharedWorker?: unknown }).SharedWorker);
}

/** [CMD-06] Watches for trusted mouse and pointer events, from the page's first script; `mouseUsed` reads them. */
async function watchMouse(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __mouse: string[] };
    w.__mouse = [];
    for (const type of ['mousedown', 'mouseup', 'click', 'dblclick', 'pointerdown', 'contextmenu', 'wheel']) {
      window.addEventListener(type, (e) => e.isTrusted && w.__mouse.push(type), { capture: true });
    }
  });
}
const mouseUsed = (page: Page) => page.evaluate(() => (window as unknown as { __mouse: string[] }).__mouse);

/**
 * [CMD-06] A page that must be driven by keyboard alone: any trusted mouse or pointer event fails
 * the test. `keyboardOnlyEmpty`: the same on a new install (`EMPTY_APP`), whose list starts empty. `hooks`: the dev
 * hooks it opens with (`test.use({ hooks: { lostGrace } })`), so a test needn't open the app twice.
 */
export const test = base.extend<{ hooks: AppHooks; app: Page; keyboardOnly: Page; keyboardOnlyEmpty: Page }>({
  hooks: [{}, { option: true }],
  app: async ({ page }, use) => {
    await goToApp(page);
    await use(page);
  },
  keyboardOnly: async ({ page }, use) => {
    await watchMouse(page);
    await goToApp(page);
    await use(page);
    expect(await mouseUsed(page), 'the mouse was used').toEqual([]);
  },
  keyboardOnlyEmpty: async ({ page, hooks }, use) => {
    await watchMouse(page);
    await openApp(page, { ...hooks, empty: true });
    await use(page);
    expect(await mouseUsed(page), 'the mouse was used').toEqual([]);
  },
});
export { expect };
