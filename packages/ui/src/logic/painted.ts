// [UI-83] [UI-84] The iPhone check's P2: iOS's back swipe shows its picture of a screen as last painted when the history
// entry over it was added. A phone screen that marks what it opens (the views screen's open view, a list's selected row)
// is painted with the mark before the screen over it comes, and so before its entry is added (`state/selection.ts`).
import { PAINT_WAIT_MS, PICTURE_WAIT_MS, type Timers } from './timing';

/**
 * Resolves once what the page shows now has been painted and iOS has taken its picture of it: `PICTURE_WAIT_MS` after
 * the second animation frame (the first's callbacks run before its paint; iOS's picture comes later still: the owner's
 * iPhone, 2026-10-31), however long a frame takes (the list under the views screen redrawn at 10,000 tasks: review F2 of
 * 73107e2). A hidden page paints nothing: at once then, and within `PAINT_WAIT_MS` for one hidden while it waits, so
 * the queue never stalls.
 */
export function windowPainted(
  win: Pick<Window, 'requestAnimationFrame'>,
  shown: () => boolean,
  timers: Timers,
): () => Promise<void> {
  return () =>
    new Promise<void>((done) => {
      if (!shown()) return done(); // the page's life (`page-life.ts`, ADR 175) says whether it is shown
      // every `PAINT_WAIT_MS` it looks again: a page hidden meanwhile resolves, a shown one goes on waiting for its frames
      let wait: unknown;
      const check = () => (shown() ? (wait = timers.set(check, PAINT_WAIT_MS)) : done());
      wait = timers.set(check, PAINT_WAIT_MS);
      win.requestAnimationFrame(() =>
        win.requestAnimationFrame(() => {
          timers.clear(wait);
          if (!shown()) return done(); // hidden meanwhile: no picture to wait for
          timers.set(done, PICTURE_WAIT_MS);
        }),
      );
    });
}

/**
 * [CMD-33] ADR 242's amendment, decision 2: calls `then` once what the page shows now has been painted (after the second
 * animation frame: the first's callbacks run before its paint). Nothing waits for it; a page that draws nothing never
 * calls it, and the click guard's cap ends its window instead.
 */
export const afterPaint =
  (win: Pick<Window, 'requestAnimationFrame'>) =>
  (then: () => void): void =>
    void win.requestAnimationFrame(() => win.requestAnimationFrame(() => then()));
