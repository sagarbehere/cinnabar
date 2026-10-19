// [UI-81] When a shown window looks for a new version again (ADR 147 decision 5): the browser looks at each launch;
// a window that stays open (a phone's app, for days) looks when it is shown again, at most once an hour.
import { UPDATE_CHECK_MS } from './timing';

/** The handler for "the window's visibility changed": calls `look` when it is shown and the last look is an hour old. */
export function lookAgainWhenShown(o: { now: () => number; shown: () => boolean; look: () => void }): () => void {
  let last = o.now(); // registering looked
  return () => {
    if (!o.shown() || o.now() - last < UPDATE_CHECK_MS) return;
    last = o.now();
    o.look();
  };
}
