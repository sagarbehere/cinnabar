// [UI-81] When an open window looks for a new version (ADR 147 decision 5): the browser looks at each launch; the
// app looks every UPDATE_CHECK_MS while the window is visible, and when it is shown again if that long has passed.
import { UPDATE_CHECK_MS, type Timers } from './timing';

/**
 * Calls `look` every UPDATE_CHECK_MS while `shown()`, and from `whenShown` (the window's visibility changed) once
 * that long has passed since the last look; that look starts the next interval, so a visible window never waits
 * longer between looks (review F1 of d384c68). Registering looked, so the first look waits. Returns how to stop.
 */
export function watchForNewVersions(o: { timers: Timers; now: () => number; shown: () => boolean; look: () => void }) {
  let last = o.now();
  let handle: unknown;
  const lookIfDue = (): boolean => {
    if (!o.shown() || o.now() - last < UPDATE_CHECK_MS) return false;
    last = o.now();
    o.look();
    return true;
  };
  const schedule = () => {
    handle = o.timers.set(() => {
      lookIfDue();
      schedule();
    }, UPDATE_CHECK_MS);
  };
  schedule();
  return {
    whenShown: () => {
      if (!lookIfDue()) return;
      o.timers.clear(handle); // the interval starts again from this look
      schedule();
    },
    stop: () => o.timers.clear(handle),
  };
}
