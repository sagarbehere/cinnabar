import { describe, expect, it } from 'vitest';
import { holdAfter, type HoldEvent } from './list-hold';

const run = (events: HoldEvent[]) => {
  let held = false;
  for (const e of events) held = holdAfter(e) ?? held;
  return held;
};
const over: HoldEvent = { kind: 'enter', pointer: 'mouse' };

describe('the list held while a pointer is over it (ADR 241)', () => {
  it('[CMD-33] a mouse or pen over the list holds it; leaving lets go', () => {
    expect(run([over])).toBe(true);
    expect(run([{ kind: 'move', pointer: 'pen' }])).toBe(true);
    expect(run([over, { kind: 'leave', pointer: 'mouse' }])).toBe(false);
  });
  it('[CMD-33] a finger never holds: its moves and lift change nothing', () => {
    expect(run([{ kind: 'enter', pointer: 'touch' }])).toBe(false);
    expect(run([over, { kind: 'leave', pointer: 'touch' }])).toBe(true); // nor let go of a mouse's hold
  });
  it('[CMD-33] a scroll lets go; the mouse moving again holds again', () => {
    expect(run([over, { kind: 'scroll' }])).toBe(false);
    expect(run([over, { kind: 'scroll' }, { kind: 'move', pointer: 'mouse' }])).toBe(true);
  });
});
