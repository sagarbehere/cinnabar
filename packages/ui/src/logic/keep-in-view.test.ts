import { describe, expect, it } from 'vitest';
import { keepInView } from './keep-in-view';

/** A row at `top` (null: not drawn), 50px tall, in a box from 0 to 400; what was done, frame by frame. */
function host(tops: (number | null)[]) {
  const done: string[] = [];
  let frame = 0;
  const frames: (() => void)[] = [];
  const row = () => {
    const top = tops[Math.min(frame, tops.length - 1)];
    if (top === null || top === undefined) return null;
    return { getBoundingClientRect: () => ({ top, bottom: top + 50 }), scrollIntoView: () => void done.push(`into view ${frame}`) } as unknown as Element;
  };
  const run = (n: number) => {
    keepInView({ row, box: () => ({ top: 0, bottom: 400 }) as DOMRect, scrollByPlace: () => void done.push(`by place ${frame}`), nextFrame: (f) => void frames.push(f) }, n);
    while (frames.length) { frame++; frames.shift()!(); }
    return done;
  };
  return run;
}

describe('keepInView', () => {
  it('[UI-25] scrolls to the row’s place until it is drawn, then brings it in each frame it is out of the box, for the frames given', () => {
    expect(host([null, 500, 100, 450, 100])(5)).toEqual(['by place 0', 'into view 1', 'into view 3']);
  });
  it('[UI-25] a row in view from the start is left where it is', () => {
    expect(host([100])(3)).toEqual([]);
  });
});
