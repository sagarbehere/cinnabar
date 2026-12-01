// [CMD-33] ADR 242: the click guard: a click on a task aimed at the open list's rows before a move the person didn't
// cause is ignored. The list loader tells it of each move (`loading.ts`); the checkbox and a row's click ask it.
import { CLICK_GUARD_CAP_MS, CLICK_GUARD_KEEP_MS, CLICK_GUARD_MS, inputNow } from '@cinnabar/ui/logic';

/** A move's window: when the rows moved, and when they were first painted after it (`Infinity` until then). */
interface Window {
  movedAt: number;
  paintedAt: number;
}

/** ADR 242's amendment, decision 2: `CLICK_GUARD_MS` after the paint, and never later than `CLICK_GUARD_CAP_MS` after the move. */
const endOf = (w: Window) => Math.min(w.paintedAt + CLICK_GUARD_MS, w.movedAt + CLICK_GUARD_CAP_MS);

/**
 * [CMD-33] ADR 242: the click guard. A move of the list's rows the person didn't cause (inside `unasked`: another device's
 * change, a row's time ending, the minute's or the day's turn) opens a window, from the move to `CLICK_GUARD_MS` after
 * the moved rows were first painted (`afterPaint`, outside the queue: nothing waits for it), capped at
 * `CLICK_GUARD_CAP_MS` after the move. An input whose target was picked after a move (a click when it is handled, a
 * swipe at its touch-down) and that happened before that move's window ended was aimed at the rows as they were. The
 * person's own command moves rows at their own click, so it opens none, and it closes those open: acting, they had seen
 * the rows as they are. On the input clock (`inputNow`), as an event's `timeStamp` is.
 */
export function clickGuard(d: { afterPaint: (then: () => void) => void }) {
  let unaskedDepth = 0;
  /** The windows of the last `CLICK_GUARD_KEEP_MS`, oldest first: a swipe is judged by the move before its touch-down. */
  let windows: Window[] = [];
  /** No window open: the person's own move, or another view's list (its rows aren't the ones that moved). */
  const close = () => void (windows = []);
  return {
    /** Runs `job`'s loads as moves the person didn't ask for. */
    async unasked<T>(job: () => Promise<T>): Promise<T> {
      unaskedDepth++;
      try {
        return await job();
      } finally {
        unaskedDepth--;
      }
    },
    close,
    /** A move of the open list's rows: an unasked one opens a window, its end set by the paint that follows. */
    moved() {
      if (!unaskedDepth) return close(); // the person's own
      const now = inputNow();
      const w: Window = { movedAt: now, paintedAt: Infinity };
      windows = [...windows.filter((o) => o.movedAt > now - CLICK_GUARD_KEEP_MS), w];
      d.afterPaint(() => void (w.paintedAt = inputNow()));
    },
    /**
     * Whether an input at `at` (an event's `timeStamp`) whose target was picked at `pickedAt` (a click: when it is handled,
     * now; a swipe: when its touch-down was) was aimed at the rows as they were before a move: picked after the move, and
     * made before its window's end. One made before the move but handled after it (a busy page) was hit-tested on the
     * moved rows, so it counts too; one picked before the move acts on the row it was aimed at.
     */
    aimedBefore: (at: number, pickedAt: number = inputNow()) =>
      windows.some((w) => w.movedAt <= pickedAt && at < endOf(w)),
  };
}
