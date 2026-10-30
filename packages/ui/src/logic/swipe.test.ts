import { describe, expect, it } from 'vitest';
import { rowSwipe } from './swipe';
import { DRAG_START_PX } from './timing';

const WIDTH = 390;
const from = { x: 100, y: 200 };

describe('a swipe on a row (ADR 173 decision 3)', () => {
  it('[UI-26] across a third of the row, right does the checkbox’s command and left opens Move to…; the row follows the finger', () => {
    const right = rowSwipe(from, WIDTH);
    expect(right.move({ x: 100 + WIDTH / 3, y: 210 })).toBe(WIDTH / 3);
    expect([right.swiping(), right.end()]).toEqual([true, 'right']);
    const left = rowSwipe(from, WIDTH);
    left.move({ x: 100 - DRAG_START_PX, y: 200 }); // across, from the first move
    left.move({ x: 100 - WIDTH / 2, y: 260 }); // drifting along the list after doesn't change the axis
    expect(left.end()).toBe('left');
  });

  it('[UI-26] a shorter swipe springs back and does nothing; a press that moves along the list first is the scroll’s, and never a swipe', () => {
    const short = rowSwipe(from, WIDTH);
    expect(short.move({ x: 100 + WIDTH / 3 - 1, y: 200 })).toBe(WIDTH / 3 - 1);
    expect(short.end()).toBeNull();
    const scroll = rowSwipe(from, WIDTH);
    expect(scroll.move({ x: 103, y: 200 + DRAG_START_PX })).toBeNull();
    expect(scroll.move({ x: 100 + WIDTH, y: 200 })).toBeNull();
    expect([scroll.swiping(), scroll.end()]).toEqual([false, null]);
    const still = rowSwipe(from, WIDTH);
    expect(still.move({ x: 102, y: 201 })).toBeNull(); // under DRAG_START_PX: a tap, so far
    expect([still.swiping(), still.end()]).toEqual([false, null]);
  });

  it('[UI-26] [UI-50] once a long-press has opened the row’s menu, the press never becomes a swipe (review F1 of 8930167)', () => {
    const held = rowSwipe(from, WIDTH);
    expect(held.move({ x: 101, y: 200 }, true)).toBeNull();
    expect(held.move({ x: 100 + WIDTH / 2, y: 200 }, true)).toBeNull();
    expect([held.swiping(), held.end()]).toEqual([false, null]);
  });
});
