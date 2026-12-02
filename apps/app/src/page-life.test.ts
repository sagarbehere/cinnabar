import { describe, expect, it } from 'vitest';
import type { Showing } from './page-life';
import { fakePage } from './state/testing';

describe('the page’s lifecycle (ADR 175)', () => {
  it('[UI-90] hidden when its visibility goes to hidden, or on pagehide, once a hide; shown when visible again, with how long it was hidden', () => {
    const page = fakePage();
    const heard: string[] = [];
    page.life.onHidden(() => heard.push('hidden'));
    page.life.onShown((s) => heard.push(`shown after ${s.hiddenMs}`));
    expect([page.life.shown(), page.life.hiddenTotalMs()]).toEqual([true, 0]);
    page.show('hidden'); // switched away, locked
    page.advance(1_000);
    expect([page.life.shown(), page.life.hiddenTotalMs()]).toEqual([false, 1_000]); // the hide going on, so far
    page.advance(350_000);
    page.show('visible');
    page.advance(9_000);
    expect(page.life.hiddenTotalMs()).toBe(351_000); // shown: the time between is no hide
    page.show('hidden'); // the app switcher, then swiped closed: a second hidden and a pagehide, the same hide
    page.show('hidden');
    page.fire('pagehide');
    expect(heard).toEqual(['hidden', 'shown after 351000', 'hidden']);
    page.show('visible');
    page.fire('pagehide'); // a page closed while shown: its one word
    expect(heard.slice(3)).toEqual(['shown after 0', 'hidden']);
  });

  it('[UI-113] each showing knows when the page was hidden again; a hide’s later words don’t move it', async () => {
    const page = fakePage();
    const showings: Showing[] = [];
    page.life.onShown((s) => void showings.push(s));
    page.show('hidden');
    page.show('visible');
    const [first] = showings as [Showing];
    expect(first.hiddenAgainAt()).toBeNull(); // still shown
    page.advance(2_000);
    page.show('hidden'); // at 3,000 by the page's clock
    page.advance(500);
    page.fire('pagehide'); // the same hide
    expect([first.hiddenAgainAt(), await first.hiddenAgain]).toEqual([3_000, 3_000]);
    page.show('visible');
    expect(showings[1]!.hiddenAgainAt()).toBeNull(); // the next showing's own
  });

  it('[UI-113] a mark asks whether the page was shown from it on: a hide since, or a page loaded hidden, says no', () => {
    const shown = fakePage();
    const atLoad = shown.life.loaded;
    const now = shown.life.mark();
    expect([shown.life.shownThroughout(atLoad), shown.life.shownThroughout(now)]).toEqual([true, true]);
    shown.show('hidden');
    const whileHidden = shown.life.mark();
    shown.show('visible');
    expect([shown.life.shownThroughout(atLoad), shown.life.shownThroughout(whileHidden)]).toEqual([false, false]);
    expect(shown.life.shownThroughout(shown.life.mark())).toBe(true); // shown again: a new moment

    const wake = fakePage('hidden'); // iOS's launch for a background wake
    const loaded = wake.life.loaded;
    wake.show('visible'); // the person opens the app, maybe hours later: no hide told, yet it wasn't shown
    expect(wake.life.shownThroughout(loaded)).toBe(false);
  });

  it('[UI-90] a page loaded hidden (a launch for a wake) is shown the first time with no hide behind it', () => {
    const heard: (number | null)[] = [];
    const loaded = fakePage('hidden');
    loaded.life.onShown((s) => heard.push(s.hiddenMs));
    loaded.show('visible');
    const woken = fakePage('hidden'); // a word of a hide before it was ever shown: still no hide to time
    woken.life.onShown((s) => heard.push(s.hiddenMs));
    woken.show('hidden');
    woken.fire('pagehide');
    woken.advance(600_000);
    woken.show('visible');
    expect([heard, woken.life.hiddenTotalMs()]).toEqual([[null, null], 600_000]); // its time counted all the same, for the job measure
  });
});

describe('the app’s windows (ADR 175)', () => {
  it('[UI-90] each window has its own id and holds a lock named for it while it lives; the open windows are those locks’ ids', async () => {
    const page = fakePage();
    expect(page.life.window).toBe('w1');
    page.held.push(`${page.held[0]!.replace(/w1$/, 'w9')}`); // another window of the app
    expect([...(await page.life.openWindows())]).toEqual(['w1', 'w9']); // not Evolu's own locks
  });
});
