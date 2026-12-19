// [UI-87] ADR 172 decision 3: the window's history as the store's Back sees it.
import { describe, expect, it } from 'vitest';
import { windowHistory } from './history';

/** A window's history in memory: its entries' states, and the popstate listeners. */
function fakeWindow(initial: unknown = null, href = 'https://tasks.example.com/') {
  const states: unknown[] = [initial];
  const location = new URL(href);
  const moves: number[] = [];
  const listeners: ((e: { state: unknown }) => void)[] = [];
  const win = {
    history: {
      get state() {
        return states.at(-1);
      },
      pushState: (state: unknown) => void states.push(state),
      replaceState: (state: unknown, _title: string, url: string) => {
        states[states.length - 1] = state;
        const next = new URL(url, location);
        location.pathname = next.pathname;
        location.search = next.search;
        location.hash = next.hash;
      },
      go: (delta: number) => void moves.push(delta),
    },
    addEventListener: (_type: string, l: (e: { state: unknown }) => void) => void listeners.push(l),
    location,
  } as unknown as Pick<Window, 'history' | 'addEventListener' | 'location'>;
  return { win, states, moves, location, pop: (state: unknown) => listeners.forEach((l) => l({ state })) };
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

describe('[UI-124] the page’s address', () => {
  it('[UI-124] read as opened, then shown as the list’s, `/`, its entry and its depth kept, its query and fragment too', () => {
    const w = fakeWindow({ cinnabarDepth: 2 }, 'https://tasks.example.com/task/a1b2?seed=x#top');
    const h = windowHistory(w.win);
    expect(h.address()).toBe('https://tasks.example.com/task/a1b2?seed=x#top');
    h.showRoot();
    expect([h.address(), w.states, h.depth()]).toEqual([
      'https://tasks.example.com/?seed=x#top',
      [{ cinnabarDepth: 2 }],
      2,
    ]);
  });
});
