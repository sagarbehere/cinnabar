// [UI-87] ADR 172 decision 3: the window's history as the store's Back sees it.
import { describe, expect, it } from 'vitest';
import { windowHistory } from './history';

/** A window's history in memory: its entries' states, and the popstate listeners. */
function fakeWindow(initial: unknown = null) {
  const states: unknown[] = [initial];
  const moves: number[] = [];
  const listeners: ((e: { state: unknown }) => void)[] = [];
  const win = {
    history: {
      get state() {
        return states.at(-1);
      },
      pushState: (state: unknown) => void states.push(state),
      go: (delta: number) => void moves.push(delta),
    },
    addEventListener: (_type: string, l: (e: { state: unknown }) => void) => void listeners.push(l),
  } as unknown as Pick<Window, 'history' | 'addEventListener'>;
  return { win, states, moves, pop: (state: unknown) => listeners.forEach((l) => l({ state })) };
}

describe('the window’s history (ADR 172 decision 3)', () => {
  it('[UI-87] each entry of the app’s carries its depth; any other entry (the page as opened, another page’s) is depth 0', () => {
    const w = fakeWindow();
    const h = windowHistory(w.win);
    expect(h.depth()).toBe(0);
    h.push(1);
    expect([h.depth(), w.states.at(-1)]).toEqual([1, { cinnabarDepth: 1 }]);
    const seen: number[] = [];
    h.onPop((d) => seen.push(d));
    w.pop({ cinnabarDepth: 2 });
    w.pop(null);
    w.pop({ cinnabarDepth: 'x' });
    h.go(-2);
    expect([seen, w.moves]).toEqual([[2, 0, 0], [-2]]);
    expect(windowHistory(fakeWindow({ cinnabarDepth: 3 }).win).depth()).toBe(3); // a reload starts where the browser is
  });
});
