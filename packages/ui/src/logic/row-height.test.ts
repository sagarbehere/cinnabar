import { describe, expect, it } from 'vitest';
import type { Virtualizer } from '@tanstack/vue-virtual';
import { rowEstimates, rowHeight } from './row-height';

/** A row as the virtualizer sees it: drawn (a box of `height`) or not (no boxes, as inside `display: none`). */
const rowEl = (index: number, height: number | null) =>
  ({
    getClientRects: () => (height === null ? [] : [{ height }]),
    getBoundingClientRect: () => ({ height: height ?? 0 }),
    getAttribute: () => String(index),
  }) as unknown as Element;
const list = (sizes: Record<string, number>) =>
  ({
    itemSizeCache: new Map(Object.entries(sizes)),
    indexFromElement: (el: Element) => Number(el.getAttribute('data-index')),
    options: {
      getItemKey: (i: number) => `row${i}`,
      estimateSize: () => 46,
      horizontal: false,
      useCachedMeasurements: false,
    },
  }) as unknown as Virtualizer<HTMLElement, Element>;
const entry = (blockSize: number) =>
  ({ borderBoxSize: [{ blockSize, inlineSize: 300 }] }) as unknown as ResizeObserverEntry;

describe('a row’s height for the list (the iPhone check’s P3)', () => {
  it('[UI-56] a drawn row: its measured height, a wrapped title’s included', () => {
    expect(rowHeight(rowEl(0, 70), entry(70), list({ row0: 46 }))).toBe(70);
  });

  it('[UI-56] a row in a hidden list (the views screen over it on the phone) keeps its height, never 0', () => {
    expect(rowHeight(rowEl(0, null), entry(0), list({ row0: 70 }))).toBe(70);
  });

  it('[UI-56] one never measured takes its estimate', () => {
    expect(rowHeight(rowEl(3, null), entry(0), list({}))).toBe(46);
  });
});

describe('the list’s guesses at a row’s height (R-261)', () => {
  it('[UI-87] B-116: the same sizes keep the heights measured (a list shown again stays where it was); new ones take the guesses', () => {
    const estimated = { task: 52, heading: 30 };
    expect(rowEstimates(estimated, { task: 52, heading: 30 })).toBe(false);
    expect(rowEstimates(estimated, { task: 58, heading: 30 })).toBe(true); // the text size changed
    expect(estimated).toEqual({ task: 58, heading: 30 });
    expect(rowEstimates(estimated, { task: 58, heading: 34 })).toBe(true);
  });
});
