import { describe, expect, it } from 'vitest';
import { fakeTimers } from '../testing';
import { windowPainted } from './painted';
import { PAINT_WAIT_MS } from './timing';

/** Animation frames a test runs one by one. */
function fakeFrames() {
  let queued: FrameRequestCallback[] = [];
  return {
    win: { requestAnimationFrame: (cb: FrameRequestCallback) => (queued.push(cb), queued.length) },
    frame: () => { const now = queued; queued = []; now.forEach((cb) => cb(0)); },
  };
}
/** Whether `p` has resolved by now: a resolved promise answers before the next task. */
const settled = (p: Promise<void>) => Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 0))]);

describe('waiting for a paint (the iPhone check’s P2)', () => {
  it('[UI-83] resolves after the second frame, not the first, whose callbacks run before its paint', async () => {
    const { win, frame } = fakeFrames();
    const painted = windowPainted(win, fakeTimers())();
    frame();
    expect(await settled(painted)).toBe(false);
    frame();
    expect(await settled(painted)).toBe(true);
  });

  it('[UI-83] resolves after its wait on a page that paints nothing (hidden), so the queue never stalls', async () => {
    const { win } = fakeFrames();
    const timers = fakeTimers();
    const painted = windowPainted(win, timers)();
    timers.advance(PAINT_WAIT_MS - 1);
    expect(await settled(painted)).toBe(false);
    timers.advance(1);
    expect(await settled(painted)).toBe(true);
  });
});
