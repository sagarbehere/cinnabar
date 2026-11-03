// [UI-18] ADR 191: while a drag, a mouse's or a finger's, is held near the list's top or bottom edge, or past it, the list
// scrolls by itself, faster nearer the edge, so a row reaches anywhere in a long list. The rows move under a pointer held
// still, so each frame that scrolls is a move of the drag too (`moved`). Its frames are injected.
import { EDGE_SCROLL_MAX_PX, EDGE_SCROLL_ZONE_PX, type Point } from './timing';

/** The scrolling list's box on the screen. */
export interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** A frame's turn (`requestAnimationFrame`), and its cancelling. */
export interface Frames {
  next: (run: () => void) => unknown;
  cancel: (handle: unknown) => void;
}

/** How far the list scrolls in a frame for a pointer at `y` (negative: up; 0: not near an edge). A short list's zones never meet. */
export function edgeSpeed(y: number, box: Pick<Box, 'top' | 'bottom'>): number {
  const zone = Math.min(EDGE_SCROLL_ZONE_PX, (box.bottom - box.top) / 4);
  const into = y < box.top + zone ? y - (box.top + zone) : y > box.bottom - zone ? y - (box.bottom - zone) : 0;
  if (into === 0 || zone <= 0) return 0;
  return Math.sign(into) * Math.ceil(EDGE_SCROLL_MAX_PX * Math.min(1, Math.abs(into) / zone));
}

export interface EdgeScrollDeps {
  frames: Frames;
  /** The list's box, or null while it isn't drawn. */
  box: () => Box | null;
  /** Scrolls the list by `dy`: whether it moved (false at its end). */
  scrollBy: (dy: number) => boolean;
  /** The list moved under the pointer: the drag's move again, at the pointer's last point. */
  moved: () => void;
}

/** A drag's scroll at the edges: `follow` each move of the pointer; `stop` at the drag's end. */
export function edgeScroll(d: EdgeScrollDeps) {
  let at: Point | null = null;
  let frame: unknown = null;
  function tick() {
    frame = null;
    const box = d.box();
    if (!at || !box || at.x < box.left || at.x > box.right) return; // beside the list (over the sidebar): no scroll
    const dy = edgeSpeed(at.y, box);
    if (dy === 0 || !d.scrollBy(dy)) return; // at the list's end it waits for the next move
    d.moved();
    frame = d.frames.next(tick);
  }
  return {
    follow(p: Point) {
      at = p;
      if (frame === null) frame = d.frames.next(tick);
    },
    stop() {
      at = null;
      if (frame !== null) d.frames.cancel(frame);
      frame = null;
    },
  };
}
