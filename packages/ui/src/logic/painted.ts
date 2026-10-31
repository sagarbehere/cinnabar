// [UI-83] [UI-84] The iPhone check's P2: iOS's back swipe shows its picture of a screen as last painted when the history
// entry over it was added. A phone screen that marks what it opens (the views screen's open view, a list's selected row)
// is painted with the mark before the screen over it comes, and so before its entry is added (`state/selection.ts`).
import { PAINT_WAIT_MS, type Timers } from './timing';

/**
 * Resolves once what the page shows now has been painted: after the second animation frame (the first's callbacks run
 * before its paint), or after `PAINT_WAIT_MS`, as a hidden page paints nothing and its queue must not wait for it.
 */
export function windowPainted(win: Pick<Window, 'requestAnimationFrame'>, timers: Timers): () => Promise<void> {
  return () => new Promise<void>((done) => {
    const wait = timers.set(done, PAINT_WAIT_MS);
    win.requestAnimationFrame(() => win.requestAnimationFrame(() => {
      timers.clear(wait);
      done();
    }));
  });
}
