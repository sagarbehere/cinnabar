import { describe, expect, it } from 'vitest';
import { createPageLife } from './page-life';

/** A page whose visibility the test sets, with its listeners. */
function fakePage(loaded: DocumentVisibilityState = 'visible') {
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) =>
    void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(listener);
  const doc = { visibilityState: loaded, addEventListener: on };
  const fire = (type: string) => listeners.get(type)?.forEach((l) => l());
  const held: string[] = [];
  const locks = {
    request: (name: string, job?: () => unknown) => (
      held.push(name),
      job && name.endsWith(':kept-typing') ? Promise.resolve(job()) : new Promise<never>(() => undefined)
    ),
    query: async () => ({ held: [...held, 'evolu-leaderlock-x'].map((name) => ({ name })) }),
  };
  let ids = 0;
  let clock = 1_000;
  return {
    advance: (ms: number) => void (clock += ms),
    life: createPageLife({
      doc: doc as unknown as Document,
      win: { addEventListener: on } as unknown as Window,
      locks: locks as unknown as LockManager,
      newId: () => `w${++ids}`,
      now: () => clock,
    }),
    held,
    show: (state: DocumentVisibilityState) => ((doc.visibilityState = state), fire('visibilitychange')),
    fire,
  };
}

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
