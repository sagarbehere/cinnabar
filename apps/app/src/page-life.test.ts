import { describe, expect, it } from 'vitest';
import { createPageLife } from './page-life';

/** A page whose visibility the test sets, with its listeners. */
function fakePage() {
  const listeners = new Map<string, (() => void)[]>();
  const on = (type: string, listener: () => void) => void (listeners.get(type) ?? listeners.set(type, []).get(type)!).push(listener);
  const doc = { visibilityState: 'visible' as DocumentVisibilityState, addEventListener: on };
  const fire = (type: string) => listeners.get(type)?.forEach((l) => l());
  const held: string[] = [];
  const locks = { request: (name: string, job?: () => unknown) => (held.push(name), job && name.endsWith(':kept-typing') ? Promise.resolve(job()) : new Promise<never>(() => undefined)), query: async () => ({ held: [...held, 'evolu-leaderlock-x'].map((name) => ({ name })) }) };
  let ids = 0;
  return {
    life: createPageLife({ doc: doc as unknown as Document, win: { addEventListener: on } as unknown as Window, locks: locks as unknown as LockManager, newId: () => `w${++ids}` }),
    held,
    show: (state: DocumentVisibilityState) => ((doc.visibilityState = state), fire('visibilitychange')),
    fire,
  };
}

describe('the page’s lifecycle (ADR 175)', () => {
  it('[UI-90] hidden when its visibility goes to hidden and again on pagehide; shown when visible again, in the order heard', () => {
    const page = fakePage();
    const heard: string[] = [];
    page.life.onHidden(() => heard.push('hidden'));
    page.life.onShown(() => heard.push('shown'));
    expect(page.life.shown()).toBe(true);
    page.show('hidden'); // switched away, locked
    expect(page.life.shown()).toBe(false);
    page.show('visible');
    page.show('hidden'); // the app switcher, then swiped closed
    page.fire('pagehide');
    expect(heard).toEqual(['hidden', 'shown', 'hidden', 'hidden']);
  });
});

describe('the app’s windows (ADR 175)', () => {
  it('[UI-90] each window has its own id and holds a lock named for it while it lives; the open windows are those locks’ ids', async () => {
    const page = fakePage();
    expect(page.life.window).toBe('w1');
    page.held.push(`${page.held[0]!.replace(/w1$/, 'w9')}`); // another window of the app
    expect([...(await page.life.openWindows())]).toEqual(['w1', 'w9']); // not Evolu's own locks
  });

  it('[UI-90] one window at a time runs a job on what the windows keep together: under a lock of the app’s own', async () => {
    const page = fakePage();
    expect(await page.life.oneAtATime(async () => 'kept')).toBe('kept');
    expect(page.held.at(-1)).toMatch(/:kept-typing$/);
  });
});

