// [CMD-33] ADR 242: the click guard: a click on a task aimed at the open list's rows before a move the person didn't
// cause is ignored. The list loader tells it of each move (`loading.ts`); the checkbox and a row's click ask it.
import { CLICK_GUARD_MS, inputNow } from '@cinnabar/ui/logic';

/**
 * [CMD-33] ADR 242: the click guard. A move of the list's rows the person didn't cause (inside `unasked`: another device's
 * change, a row's time ending, the minute's or the day's turn) opens a window, from the move until `CLICK_GUARD_MS`
 * after the moved rows were painted; a click whose input happened inside it was aimed at the rows as they were. The
 * person's own command moves rows at their own click, so it opens none, and it closes one open: acting, they had seen
 * the rows as they are. Both ends on the input clock (`inputNow`), so a busy page judges a click by when it happened.
 */
export function clickGuard(d: { painted: (o: { picture: false }) => Promise<void> }) {
  let unaskedDepth = 0;
  let window = { from: Infinity, paintedAt: Infinity };
  /** No window open: the person's own move, or another view's list (its rows aren't the ones that moved). */
  const close = () => void (window = { from: Infinity, paintedAt: Infinity });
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
    moved() {
      if (!unaskedDepth) return close(); // the person's own
      const mine = { from: inputNow(), paintedAt: Infinity };
      window = mine;
      void d.painted({ picture: false }).then(() => {
        if (window === mine) mine.paintedAt = inputNow(); // a later move's window replaces this one
      });
    },
    /** Whether an input at `at` (an event's `timeStamp`) was aimed at the rows as they were before a move. */
    aimedBefore: (at: number) => at >= window.from && at < window.paintedAt + CLICK_GUARD_MS,
  };
}
