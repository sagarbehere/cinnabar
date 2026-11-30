import { describe, expect, it } from 'vitest';
import { holdAfter, type HoldEvent } from './list-hold';

const run = (events: HoldEvent[], finger = false) => {
  let held = false;
  for (const e of events) held = holdAfter(e, finger) ?? held;
  return held;
};
const over: HoldEvent = { kind: 'enter', pointerType: 'mouse' };

describe('the list held while a mouse is over it (ADR 241)', () => {
  it('[CMD-33] a mouse (a trackpad’s too) over the list holds it; leaving lets go', () => {
    expect(run([over])).toBe(true);
    expect(run([{ kind: 'move', pointerType: 'mouse' }])).toBe(true);
    expect(run([over, { kind: 'leave', pointerType: 'mouse' }])).toBe(false);
  });
  it('[CMD-33] a pen or a finger on a computer’s screen neither holds nor lets go of a mouse’s hold', () => {
    expect(run([{ kind: 'enter', pointerType: 'pen' }])).toBe(false);
    expect(run([over, { kind: 'leave', pointerType: 'touch' }])).toBe(true);
  });
  it('[CMD-33] where the main pointer is a finger nothing holds, a mouse’s move included (iOS sends one at a tapped point)', () => {
    expect(run([over, { kind: 'move', pointerType: 'mouse' }], true)).toBe(false);
  });
  it('[CMD-33] the person’s scroll (the wheel, a trackpad’s swipe) lets go; the mouse moving again holds again', () => {
    expect(run([over, { kind: 'wheel' }])).toBe(false);
    expect(run([over, { kind: 'wheel' }, { kind: 'move', pointerType: 'mouse' }])).toBe(true);
  });
});
