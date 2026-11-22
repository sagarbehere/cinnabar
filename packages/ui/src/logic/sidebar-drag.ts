// [UI-115] ADR 218 decision 7: a view or a sidebar group dragged in the sidebar, on a computer. A mouse's or a trackpad's
// press on a view or on a group's heading becomes a drag once it moves `DRAG_START_PX` (a shorter one stays a click), and
// where a drop would land is marked; the drop's place is core's (`sidebarDrop`), the drag's pointer `drag-pointer.ts`'s.
import type { Arranged, SidebarMove, SidebarSpot } from '@cinnabar/core';
import { movedPast, type Point } from './timing';
import { byMouse, ownPointer } from './press-kind';

/** The `data-sidebar-part` of the sidebar's parts: the built-in views, Saved views, else a group's id. */
export const SIDEBAR_SECTION = { builtin: 'builtin', saved: 'saved' } as const;

type Edge = 'top' | 'bottom';
/** Where a drop would land, as the sidebar marks it: a line at a view's edge, a heading outlined, a line at a section's edge. */
export type SidebarMark = { view: string; edge: Edge } | { heading: string | null } | { section: string; edge: Edge };

/**
 * [UI-115] The mark for the move core decided (`sidebarDrop`): a view goes at a view's edge, or last in a section (its
 * heading outlined); a group at a group's edge, first (after the built-in views) or last (before Saved views).
 */
export function sidebarMark(move: SidebarMove): SidebarMark {
  const p = move.position;
  if (move.kind !== 'group') {
    if (typeof p === 'object')
      return 'before' in p ? { view: p.before, edge: 'top' } : { view: p.after, edge: 'bottom' };
    return { heading: move.group }; // 'last' in that section ('first' no drop of a view makes)
  }
  if (p === 'first') return { section: SIDEBAR_SECTION.builtin, edge: 'bottom' };
  if (p === 'last') return { section: SIDEBAR_SECTION.saved, edge: 'top' };
  return 'before' in p ? { section: p.before, edge: 'top' } : { section: p.after, edge: 'bottom' };
}

/** What a press in the sidebar would drag: the view under it, or the group whose heading it is on; none elsewhere. */
export function pressedItem(target: Element | null): Arranged | null {
  const view = target?.closest<HTMLElement>('[data-view-id]')?.dataset.viewId;
  if (view) return { view };
  const group = target?.closest<HTMLElement>('[data-group-id]')?.dataset.groupId;
  return group ? { group } : null;
}

export interface SidebarPressDeps {
  /** Whether the sidebar drags now: on a computer (not the phone's arrangement, nor under a finger). */
  drags: () => boolean;
  /** The press moved far enough: the drag starts, at this move. */
  started: (item: Arranged, e: PointerEvent) => void;
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

/** [UI-115] A press on the sidebar that may become a drag: the window's moves are watched until it moves far enough or ends. */
export function createSidebarPress(d: SidebarPressDeps) {
  let pressed: { item: Arranged; at: Point } | null = null;
  const pointer = ownPointer(); // R-357: another pointer's moves and lift are no part of the press
  const end = (e: Event) => (pointer.owns(e) ? stop() : undefined);
  const stop = () => {
    pressed = null;
    pointer.forget();
    d.win.removeEventListener('pointermove', move);
    d.win.removeEventListener('pointerup', end);
    d.win.removeEventListener('pointercancel', end);
  };
  function move(e: Event) {
    const p = e as PointerEvent;
    if (!pressed || !pointer.owns(p) || !movedPast(pressed.at, { x: p.clientX, y: p.clientY })) return;
    const { item } = pressed;
    stop();
    d.started(item, p);
  }
  function down(e: PointerEvent) {
    if (!d.drags() || !byMouse(e) || e.button !== 0) return;
    const item = pressedItem(e.target as Element | null);
    if (!item) return;
    stop(); // a press left over (its lift outside the window)
    pressed = { item, at: { x: e.clientX, y: e.clientY } };
    pointer.hold(e);
    d.win.addEventListener('pointermove', move);
    d.win.addEventListener('pointerup', end);
    d.win.addEventListener('pointercancel', end);
  }
  return { down, dispose: stop };
}

type Span = Pick<DOMRect, 'top' | 'bottom'>;
/** A part of the sidebar as drawn (its `data-sidebar-part`): its box, and its views' and heading's boxes. */
export interface DrawnPart {
  box: Span;
  items: { on: SidebarSpot['on']; box: Span }[];
}

/** The one of `list` whose box holds `y`, else the nearest (a gap between rows is its neighbour's). */
function nearest<T extends { box: Span }>(list: readonly T[], y: number): T | undefined {
  const away = (b: Span) => (y < b.top ? b.top - y : y > b.bottom ? y - b.bottom : 0);
  return [...list].sort((a, b) => away(a.box) - away(b.box))[0];
}
const upperHalf = (b: Span, y: number) => y < (b.top + b.bottom) / 2;

/** [UI-115] What a drag at height `y` over the sidebar's views is over: the item nearest it, in the part nearest it, and the halves. */
export function sidebarSpotAt(parts: readonly DrawnPart[], y: number): SidebarSpot | null {
  const part = nearest(parts, y);
  const item = part && nearest(part.items, y);
  if (!part || !item) return null;
  return { on: item.on, upper: upperHalf(item.box, y), sectionUpper: upperHalf(part.box, y) };
}
