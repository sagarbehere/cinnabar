// [UI-87] ADR 172 decision 3: the browser's history, as the store's Back sees it (`HistoryHost`, `state/phone-history.ts`).
// The one place that touches `window.history`: each of the app's entries carries its depth among them. [UI-124] And the
// page's address as it was opened, which a task's web address is read from, then shown as the list's (`/`).
import type { HistoryHost } from './state/phone-history';

/** The entry's depth, read from what the app put in it; 0 for any other (the page as it was opened). */
const depthOf = (entry: unknown): number => {
  const depth = (entry as { cinnabarDepth?: unknown } | null)?.cinnabarDepth;
  return typeof depth === 'number' ? depth : 0;
};

export function windowHistory(win: Pick<Window, 'history' | 'addEventListener' | 'location'>): HistoryHost {
  return {
    address: () => win.location.href,
    showRoot: () => {
      const { search, hash } = win.location;
      win.history.replaceState(win.history.state, '', `/${search}${hash}`); // the entry's depth kept
    },
    depth: () => depthOf(win.history.state),
    push: (depth) => win.history.pushState({ cinnabarDepth: depth }, ''),
    go: (delta) => win.history.go(delta),
    onPop: (listener) => win.addEventListener('popstate', (e) => listener(depthOf(e.state))),
  };
}
