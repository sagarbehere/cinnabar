// [CMD-33] ADR 242: the click guard: a click on a task aimed at the open list's rows before a move the person didn't
// cause is ignored. The list loader tells it of each move (`loading.ts`); the checkbox and a row's click ask it.
import type { GuardCause, GuardInput } from '@cinnabar/core';
import type { PageLife } from '../page-life';
import { CLICK_GUARD_CAP_MS, CLICK_GUARD_KEEP_MS, CLICK_GUARD_MS, inputNow } from '@cinnabar/ui/logic';

/**
 * [CMD-33] ADR 242's amendment, decision 4: the guard only watches, for a week from the build that carries it: a click
 * it would ignore goes through and is noted in the diagnostic log; then the owner decides on, or off and removed.
 */
export const CLICK_GUARD_WATCHES = true;

/** What the watching guard notes: a click it would have ignored, or a move whose rows were painted after its cap. */
export type GuardNote =
  | { kind: 'caught'; input: GuardInput; afterMs: number; cause: GuardCause }
  | { kind: 'late'; afterMs: number; cause: GuardCause };

/** A move's window: when the rows moved and why, and when they were first painted after it (`Infinity` until then). */
interface Window {
  movedAt: number;
  paintedAt: number;
  cause: GuardCause;
}

/** ADR 242's amendment, decision 2: `CLICK_GUARD_MS` after the paint, and never later than `CLICK_GUARD_CAP_MS` after the move. */
const endOf = (w: Window) => Math.min(w.paintedAt + CLICK_GUARD_MS, w.movedAt + CLICK_GUARD_CAP_MS);

/**
 * [CMD-33] ADR 242: the click guard. A move of the list's rows the person didn't cause (inside `unasked`, with its cause:
 * another device's change, a row's time ending, the minute's or the day's turn) opens a window, from the move to
 * `CLICK_GUARD_MS` after the moved rows were first painted (`afterPaint`, outside the queue: nothing waits for it), capped
 * at `CLICK_GUARD_CAP_MS` after the move. An input whose target was picked after a move (a click when it is handled, a
 * swipe at its touch-down) and that happened before that move's window ended was aimed at the rows as they were. The
 * person's own command moves rows at their own click, so it opens none, and it closes those open: acting, they had seen
 * the rows as they are. On the input clock (`inputNow`), as an event's `timeStamp` is. `watches`: such an input goes
 * through, `noted` hears of it (decision 4), and of a move painted after the cap.
 */
export function clickGuard(d: {
  afterPaint: (then: () => void) => void;
  watches: boolean;
  noted: (note: GuardNote) => void;
  /** The page's life (`page-life.ts`): a move painted after a hide, or in a page loaded hidden, was late for the sleep, not slow. */
  life: Pick<PageLife, 'mark' | 'shownThroughout'>;
}) {
  /** The causes of the unasked jobs running, innermost last: a move among them is the innermost's. */
  const causes: GuardCause[] = [];
  /** The windows of the last `CLICK_GUARD_KEEP_MS`, oldest first: a swipe is judged by the move before its touch-down. */
  let windows: Window[] = [];
  /** No window open: the person's own move, or another view's list (its rows aren't the ones that moved). */
  const close = () => void (windows = []);
  return {
    /** Runs `job`'s loads as moves the person didn't ask for, for `cause`. */
    async unasked<T>(cause: GuardCause, job: () => Promise<T>): Promise<T> {
      causes.push(cause);
      try {
        return await job();
      } finally {
        causes.pop();
      }
    },
    close,
    /** A move of the open list's rows: an unasked one opens a window, its end set by the paint that follows. */
    moved() {
      const cause = causes.at(-1);
      if (cause === undefined) return close(); // the person's own
      const now = inputNow();
      const w: Window = { movedAt: now, paintedAt: Infinity, cause };
      windows = [...windows.filter((o) => o.movedAt > now - CLICK_GUARD_KEEP_MS), w];
      const mark = d.life.mark();
      d.afterPaint(() => {
        w.paintedAt = inputNow();
        const afterMs = w.paintedAt - w.movedAt;
        const shownThroughout = d.life.shownThroughout(mark); // a hidden page paints nothing until it is shown again
        if (d.watches && shownThroughout && afterMs > CLICK_GUARD_CAP_MS) d.noted({ kind: 'late', afterMs, cause });
      });
    },
    /**
     * Whether the guard ignores `input` at `at` (an event's `timeStamp`) whose target was picked at `pickedAt` (a click:
     * when it is handled, now; a swipe: when its touch-down was): it was aimed at the rows as they were before a move,
     * picked after the move and made before its window's end. One made before the move but handled after it (a busy
     * page) was hit-tested on the moved rows, so it counts too; one picked before the move acts on the row it was aimed
     * at. Watching, it is noted and goes through.
     */
    ignored(input: GuardInput, at: number, pickedAt: number = inputNow()): boolean {
      const w = windows.findLast((o) => o.movedAt <= pickedAt && at < endOf(o));
      if (!w) return false;
      if (!d.watches) return true;
      d.noted({ kind: 'caught', input, afterMs: Math.max(0, at - w.movedAt), cause: w.cause });
      return false;
    },
  };
}
