// [UI-18] ADR 191: a drag's scroll at the list's edges (`edge-scroll.ts`), on frames run by hand.
import { describe, expect, it } from 'vitest';
import { edgeScroll, edgeSpeed } from './edge-scroll';
import { EDGE_SCROLL_MAX_PX, EDGE_SCROLL_ZONE_PX } from './timing';

const box = { top: 100, bottom: 900, left: 0, right: 400 };

function host(o: { end?: number } = {}) {
  let next: (() => void) | null = null;
  const log: string[] = [];
  let top = 0;
  const scroll = edgeScroll({
    frames: { next: (run) => ((next = run), run), cancel: (h) => void (h === next && (next = null)) },
    box: () => box,
    scrollBy: (dy) => {
      const to = Math.max(0, Math.min(o.end ?? Infinity, top + dy));
      const moved = to !== top;
      top = to;
      return moved;
    },
    moved: () => void log.push(`moved at ${top}`),
  });
  const frame = () => {
    const run = next;
    next = null;
    run?.();
  };
  return { scroll, log, frame, pending: () => next !== null, top: () => top };
}

describe('a drag’s scroll at the list’s edges (ADR 191)', () => {
  it('[UI-18] none in the middle; faster nearer an edge, the most at it and past it; up at the top, down at the bottom', () => {
    expect(edgeSpeed(500, box)).toBe(0);
    expect(edgeSpeed(box.top + EDGE_SCROLL_ZONE_PX, box)).toBe(0);
    const near = edgeSpeed(box.bottom - EDGE_SCROLL_ZONE_PX / 4, box);
    const nearer = edgeSpeed(box.bottom - 1, box);
    expect(near).toBeGreaterThan(0);
    expect(nearer).toBeGreaterThan(near);
    expect(edgeSpeed(box.bottom, box)).toBe(EDGE_SCROLL_MAX_PX);
    expect(edgeSpeed(box.bottom + 200, box)).toBe(EDGE_SCROLL_MAX_PX); // a finger past the list, over the toast or the +
    expect(edgeSpeed(box.top - 50, box)).toBe(-EDGE_SCROLL_MAX_PX); // over the header
    expect(edgeSpeed(box.top + 1, box)).toBeLessThan(0);
  });

  it('[UI-18] a short list’s zones never meet: its middle stays still', () => {
    const short = { top: 0, bottom: 80 };
    expect(edgeSpeed(40, short)).toBe(0);
    expect(edgeSpeed(1, short)).toBeLessThan(0);
    expect(edgeSpeed(79, short)).toBeGreaterThan(0);
  });

  it('[UI-18] held at the bottom, each frame scrolls and moves the drag again, until the list’s end; a move back to the middle, or the drag’s end, stops it', () => {
    const h = host({ end: 3 * EDGE_SCROLL_MAX_PX });
    h.scroll.follow({ x: 200, y: box.bottom });
    for (let i = 0; i < 5; i++) h.frame();
    expect(h.log).toEqual([1, 2, 3].map((n) => `moved at ${n * EDGE_SCROLL_MAX_PX}`)); // at its end: no more frames
    expect(h.pending()).toBe(false);
    h.scroll.follow({ x: 200, y: box.top }); // back up
    h.frame();
    expect(h.top()).toBe(2 * EDGE_SCROLL_MAX_PX);
    h.scroll.follow({ x: 200, y: 500 });
    h.frame();
    expect(h.pending()).toBe(false);
    h.scroll.follow({ x: 200, y: box.top });
    h.scroll.stop();
    expect(h.pending()).toBe(false);
    h.frame();
    expect(h.top()).toBe(2 * EDGE_SCROLL_MAX_PX);
  });

  it('[UI-19] beside the list (over the sidebar) nothing scrolls, at any height; many moves in a frame scroll once', () => {
    const h = host();
    h.scroll.follow({ x: box.left - 10, y: box.bottom });
    h.frame();
    expect(h.top()).toBe(0);
    h.scroll.follow({ x: 200, y: box.bottom });
    h.scroll.follow({ x: 201, y: box.bottom });
    h.frame();
    expect(h.top()).toBe(EDGE_SCROLL_MAX_PX);
  });
});
