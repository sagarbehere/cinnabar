// [UI-87] ADR 172 decision 3: the browser's history, as the store's Back sees it (`HistoryHost`, `state/phone-history.ts`).
// The one place that touches `window.history`: each of the app's entries carries its depth among them.
import type { HistoryHost } from './state/phone-history';

/** The entry's depth, read from what the app put in it; 0 for any other (the page as it was opened). */
const depthOf = (entry: unknown): number => {
  const depth = (entry as { cinnabarDepth?: unknown } | null)?.cinnabarDepth;
  return typeof depth === 'number' ? depth : 0;
};

export function windowHistory(win: Pick<Window, 'history' | 'addEventListener'>): HistoryHost {
  return {
    depth: () => depthOf(win.history.state),
    push: (depth) => win.history.pushState({ cinnabarDepth: depth }, ''),
    go: (delta) => win.history.go(delta),
    onPop: (listener) => win.addEventListener('popstate', (e) => listener(depthOf(e.state))),
  };
}
