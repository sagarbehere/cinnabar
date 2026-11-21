// [UI-18] [UI-19] The task list as a drag sees it: the gap and the row under a point, and (ADR 191) its box and its
// scroll, for the scroll at its edges (`edge-scroll.ts`). The list's component draws it; this reads it.
import type { Box } from './edge-scroll';

/** A drawn row's span in the list, from its top: the virtualizer's measurements. */
export interface Span {
  start: number;
  end: number;
}

/**
 * The gap (above which row) and the row under a point, in the rows' indexes, for a list drawn in `box` with rows at
 * `spans`. Null beside the list; above or below its rows, the first or the last.
 */
export function hitAt(
  box: Pick<Box, 'top' | 'left' | 'right'>,
  spans: readonly Span[],
  x: number,
  y: number,
): { gap: number; hovered: number } | null {
  if (x < box.left || x > box.right) return null;
  const offset = y - box.top;
  if (!spans.length) return { gap: 0, hovered: -1 };
  let hovered = spans.findIndex((m) => offset >= m.start && offset < m.end);
  if (hovered === -1) hovered = offset < 0 ? 0 : spans.length - 1;
  const m = spans[hovered]!;
  return { hovered, gap: offset > (m.start + m.end) / 2 ? hovered + 1 : hovered };
}

/** ADR 191: the scrolling element's box on the screen, and a scroll by `dy` that says whether it moved (false at its end). */
export function scrollSurface(scroller: () => HTMLElement | undefined) {
  return {
    box: (): Box | null => scroller()?.getBoundingClientRect() ?? null,
    scrollBy(dy: number): boolean {
      const el = scroller();
      if (!el) return false;
      const before = el.scrollTop;
      el.scrollTop += dy;
      return el.scrollTop !== before;
    },
  };
}
