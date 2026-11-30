// [CMD-33] ADR 242: the click guard: a click on a task aimed at the open list's rows before a move the person didn't
// cause is ignored. The list loader tells it of each move (`loading.ts`); the checkbox and a row's click ask it.
import { CLICK_GUARD_MS, inputNow } from '@cinnabar/ui/logic';

/**
 * [CMD-33] ADR 242: the click guard. A move of the list's rows the person didn't cause (inside `unasked`: another device's
 * change, a row's time ending, the minute's or the day's turn) opens a window that ends `CLICK_GUARD_MS` after the moved
 * rows were painted: a click handled after the move whose input happened before that end was aimed at the rows as they
 * were (made before the move but handled after it, by a busy page, it was still hit-tested on the moved rows). The
 * person's own command moves rows at their own click, so it opens none, and it closes one open: acting, they had seen
 * the rows as they are. On the input clock (`inputNow`), as an event's `timeStamp` is.
 */
export function clickGuard(d: { painted: (o: { picture: false }) => Promise<void> }) {
  let unaskedDepth = 0;
  let window = { paintedAt: -Infinity }; // none open: every input is after its end
  /** The window an unasked job's move opened, its end to be set when that job's rows are painted. */
  let unpainted: { paintedAt: number } | null = null;
  /** Sets the end of the window the finished job opened, once its rows are painted (`windowPainted` never rejects). */
  const paintedEnd = async () => {
    const mine = unpainted;
    unpainted = null;
    if (!mine) return;
    await d.painted({ picture: false });
    if (window === mine) mine.paintedAt = inputNow(); // a later move's window replaces this one
  };
  /** No window open: the person's own move, or another view's list (its rows aren't the ones that moved). */
  const close = () => void (window = { paintedAt: -Infinity });
  return {
    /**
     * Runs `job`'s loads as moves the person didn't ask for; a move among them is painted once the outermost such job is
     * done (its rows' data loaded too), or has failed (its error the queue's), and the job settles when it has been, its
     * window's end set: never left open by a failure.
     */
    async unasked<T>(job: () => Promise<T>): Promise<T> {
      unaskedDepth++;
      try {
        return await job();
      } finally {
        unaskedDepth--;
        if (!unaskedDepth) await paintedEnd();
      }
    },
    close,
    /** A move of the open list's rows: an unasked one opens a window, its end set once `unasked`'s job is painted. */
    moved() {
      if (!unaskedDepth) return close(); // the person's own
      window = unpainted = { paintedAt: Infinity };
    },
    /**
     * Whether an input at `at` (an event's `timeStamp`), handled now, was aimed at the rows as they were before the last
     * move: any input before `CLICK_GUARD_MS` after its paint. One that happened before the move but is handled after
     * it (a busy page) was hit-tested on the moved rows, so it counts too; one handled before the move never asks.
     */
    aimedBefore: (at: number) => at < window.paintedAt + CLICK_GUARD_MS,
  };
}
