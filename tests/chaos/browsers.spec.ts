import { chromium, type Browser, type Page } from '@playwright/test';
import { EMPTY_APP, expect, test, watchForFaults } from '../e2e/support/fixtures';
import { withHooks } from '../e2e/support/hooks';
import { mod } from '../e2e/support/keys';
import { sidebar } from '../e2e/support/landmarks';
import { joinAccount, syncThisAccount } from '../e2e/support/sync';
import { startTestRelay, type TestRelay } from '../sync/relay';
import { relayProxy, type RelayProxy } from '../sync/relay-proxy';

// The chaos test in the browsers (ADR 156), by hand (`npm run test:chaos`): the built web app in WebKit, standing
// in for the Mac app (its webview's engine), and in Chromium, one account syncing through the test relay. Each page
// reaches the relay through its own proxy, cut and restored at random, while keys edit the list on both; then,
// all reconnected, both pages hold the same synced data. The keys are random, so a run doesn't repeat: a failure
// is a bug, and its trace (kept) shows what was pressed.

const MINUTES = Number(process.env.CHAOS_MINUTES ?? 3);
/** The chance on each key that a page's connection is cut, or restored. */
const TOGGLE = 0.05;
/** How long the pages may take to agree once both are back online (Evolu's backoff is at most 30 s). */
const AGREE_MS = 90_000;
const POLL_MS = 500;

/** What a person might press in the list: moves, edits, undo, and a new task or subtask now and then. */
const KEYS = ['J', 'K', 'ArrowDown', 'ArrowUp', 'Shift+ArrowDown', 'X', 'Delete', 'Tab', 'Shift+Tab', 'E', `${mod}+z`, `Shift+${mod}+z`, `${mod}+ArrowDown`, `${mod}+1`, `${mod}+2`, `${mod}+3`];
const NEW_TASK = [`${mod}+n`, 'Shift+N'];

const pick = <T>(items: readonly T[]): T => items[Math.floor(Math.random() * items.length)]!;

/** One random action, then Escape, so a question or picker it opened never holds the next key. */
async function randomAction(page: Page, n: number): Promise<boolean> {
  const made = Math.random() < 0.25;
  if (made) {
    await page.keyboard.press(pick(NEW_TASK));
    await page.keyboard.type(`Chaos ${n}`);
    await page.keyboard.press('Enter');
  } else {
    await page.keyboard.press(pick(KEYS));
  }
  await page.keyboard.press('Escape');
  return made; // whether it typed a new task
}

const synced = (page: Page) => withHooks(page, (h) => h.__reads.synced());

/** Polls until both pages hold the same synced data twice in a row; fails after `AGREE_MS` showing the difference. */
async function agree(pages: Page[]): Promise<number> {
  const deadline = Date.now() + AGREE_MS;
  let last = '';
  for (;;) {
    await Promise.all(pages.map((p) => withHooks(p, (h) => h.__cinnabar.idle())));
    const all = await Promise.all(pages.map(synced));
    const text = JSON.stringify(all[0]);
    if (all.every((t) => JSON.stringify(t) === text) && text === last) return (all[0]!.task ?? []).length;
    last = all.every((t) => JSON.stringify(t) === text) ? text : '';
    if (Date.now() > deadline) expect(all[1], 'the pages hold different data').toEqual(all[0]);
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

let relay: TestRelay | undefined;
let proxies: RelayProxy[] = [];
let other: Browser | undefined;
test.afterEach(async () => {
  await other?.close();
  for (const p of proxies) await p.close();
  await relay?.close();
});

test('[SYNC-06] the web app in WebKit and in Chromium, cut off at random while both edit: both end with the same data', async ({ page: mac }) => { // the WebKit page (the config's one project) stands in for the Mac app; the Chromium page is opened here
  test.setTimeout((MINUTES + 5) * 60_000);
  relay = await startTestRelay();
  proxies = [await relayProxy(relay.url), await relayProxy(relay.url)];
  other = await chromium.launch();
  const web = await (await other.newContext({ serviceWorkers: 'block' })).newPage();
  const checkWeb = watchForFaults(web);
  const pages = [mac, web];

  await mac.goto(EMPTY_APP);
  await web.goto(new URL(EMPTY_APP, mac.url()).href); // the same server
  for (const p of pages) await expect(p.getByRole('tree')).toBeFocused();
  // WebKit here keeps nothing over a reload (sync-setup.spec.ts), so it makes the account and Chromium, which does, joins.
  const phrase = await syncThisAccount(mac, proxies[0]!.url);
  await joinAccount(web, phrase, proxies[1]!.url);
  await agree(pages);

  const online = [true, true];
  const end = Date.now() + MINUTES * 60_000;
  let typed = 0;
  for (let n = 0; Date.now() < end; n++) {
    const i = Math.floor(Math.random() * 2);
    if (Math.random() < TOGGLE) {
      if (online[i]) proxies[i]!.cut(); else proxies[i]!.restore();
      online[i] = !online[i];
    }
    if (await randomAction(pages[i]!, n)) typed++;
  }
  for (const p of proxies) p.restore();
  expect(typed, 'the run typed too few tasks to test anything').toBeGreaterThan(5);
  // What is left is chance (a Delete takes a whole branch Tab built, an undo a creation), so how many remain proves
  // nothing; a task each page adds now, which both must hold, proves creating and syncing still work.
  // Through the command, as a key runs it: the random keys may have left a page anywhere (a picker, a field, the Trash).
  for (const [i, p] of pages.entries()) await withHooks(p, (h, title) => h.__cinnabar.run('task.new', { title }), `Chaos end ${i}`);
  await agree(pages);
  for (const p of pages) expect((await synced(p)).task?.map((t) => t.title)).toEqual(expect.arrayContaining(['Chaos end 0', 'Chaos end 1']));
  checkWeb();
});

test('[SYNC-24] a connection that dies without closing is found: a check takes the dot off Synced, and the connection is rebuilt by itself (ADR 185)', async ({ page }) => {
  test.setTimeout(5 * 60_000);
  relay = await startTestRelay();
  proxies = [await relayProxy(relay.url)];
  await page.goto(EMPTY_APP);
  await expect(page.getByRole('tree')).toBeFocused();
  await syncThisAccount(page, proxies[0]!.url);
  const green = sidebar(page).getByRole('button', { name: /^Synced/ });
  await expect(green).toBeVisible({ timeout: AGREE_MS });
  proxies[0]!.stall(); // the path dies; nothing closes, so nothing tells the app
  await page.evaluate(() => window.dispatchEvent(new Event('online'))); // a check now, as when back online (else within SYNC_CHECK_MS)
  await expect(green).toHaveCount(0, { timeout: 5_000 }); // the check waits for its answer: Syncing, never green
  await expect.poll(() => proxies[0]!.accepted(), { timeout: 150_000 }).toBeGreaterThan(1); // unanswered for Evolu's 90 s: rebuilt
  await expect(green).toBeVisible({ timeout: AGREE_MS }); // synced again on the new connection, untouched
});
