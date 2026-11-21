// [UI-18] The list as a drag sees it (`list-surface.ts`).
import { describe, expect, it } from 'vitest';
import { hitAt, scrollSurface } from './list-surface';

const box = { top: 100, left: 0, right: 400 };
const spans = [
  { start: 0, end: 40 },
  { start: 40, end: 80 },
  { start: 80, end: 120 },
];

describe('the list under a drag', () => {
  it('[UI-18] a point over a row’s upper half is the gap above it, over its lower half the gap below; beside the list, nothing', () => {
    expect(hitAt(box, spans, 10, 100 + 50)).toEqual({ hovered: 1, gap: 1 });
    expect(hitAt(box, spans, 10, 100 + 70)).toEqual({ hovered: 1, gap: 2 });
    expect(hitAt(box, spans, 401, 150)).toBeNull();
  });

  it('[UI-18] above the rows the first, below them the last; an empty list has the one gap', () => {
    expect(hitAt(box, spans, 10, 50)).toEqual({ hovered: 0, gap: 0 });
    expect(hitAt(box, spans, 10, 900)).toEqual({ hovered: 2, gap: 3 });
    expect(hitAt(box, [], 10, 150)).toEqual({ gap: 0, hovered: -1 });
  });

  it('[UI-18] ADR 191: a scroll says whether it moved; none while the list isn’t drawn', () => {
    const el = {
      scrollTop: 0,
      getBoundingClientRect: () => ({ top: 1, bottom: 2, left: 3, right: 4 }),
    } as unknown as HTMLElement;
    let max = 30;
    Object.defineProperty(el, 'scrollTop', {
      get: () => top,
      set: (v: number) => void (top = Math.min(max, Math.max(0, v))),
    });
    let top = 0;
    const surface = scrollSurface(() => el);
    expect([surface.scrollBy(20), surface.scrollBy(20), surface.scrollBy(20)]).toEqual([true, true, false]);
    max = 0;
    expect(surface.box()).toEqual({ top: 1, bottom: 2, left: 3, right: 4 });
    expect(scrollSurface(() => undefined).scrollBy(10)).toBe(false);
    expect(scrollSurface(() => undefined).box()).toBeNull();
  });
});
