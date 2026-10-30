// [UI-26] ADR 173 decision 3: a swipe on a row in the phone's arrangement. A press that moves DRAG_START_PX picks its
// axis once: across, it is a swipe and the row follows the finger; along the list, it is the list's scroll, and the swipe
// gives way (as the long-press does, `long-press.ts`). Let go at least SWIPE_FRACTION of the row's width across, it
// does what the row's checkbox does (right) or opens *Move to…* for the row (left); shorter, it springs back and does nothing.
import { DRAG_START_PX, SWIPE_FRACTION } from './timing';

interface Point {
  x: number;
  y: number;
}

/** What a swipe let go far enough does: the row's command for each way. */
// arch-exception(command-id-list): [UI-26] names the two commands a swipe runs, one per way: the spec's own table, which no command's metadata holds
export const SWIPE_COMMANDS = { right: 'task.toggleComplete', left: 'task.moveTo' } as const;
export type SwipeWay = keyof typeof SWIPE_COMMANDS;

/** A press on one row that may become a swipe: `move` gives how far the row is drawn across (null: not a swipe, or not yet). */
export function rowSwipe(from: Point, width: number) {
  let axis: 'across' | 'along' | null = null;
  let offset = 0;
  return {
    /** `menuOpen`: a long-press has opened the row's menu ([UI-26]): the press is the menu's now, and never a swipe after (review F1 of 8930167). */
    move(at: Point, menuOpen = false): number | null {
      if (menuOpen && axis !== 'across') axis = 'along';
      const dx = at.x - from.x;
      const dy = at.y - from.y;
      if (axis === null && Math.hypot(dx, dy) >= DRAG_START_PX) axis = Math.abs(dx) > Math.abs(dy) ? 'across' : 'along';
      if (axis !== 'across') return null;
      offset = dx;
      return offset;
    },
    /** Whether the press has become a swipe: the click its lift may send is then not a tap. */
    swiping: () => axis === 'across',
    /** Let go: the way it does something, or null (too short, along the list, or no move). */
    end(): SwipeWay | null {
      if (axis !== 'across' || Math.abs(offset) < width * SWIPE_FRACTION) return null;
      return offset > 0 ? 'right' : 'left';
    },
  };
}
