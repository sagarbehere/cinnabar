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
    const painted = windowPainted(win, () => true, fakeTimers())();
    frame();
    expect(await settled(painted)).toBe(false);
    frame();
    expect(await settled(painted)).toBe(true);
  });

  it('[UI-83] waits for the second frame however long the first takes (review F2 of 73107e2)', async () => {
    const { win, frame } = fakeFrames();
    const timers = fakeTimers();
    const painted = windowPainted(win, () => true, timers)();
    timers.advance(PAINT_WAIT_MS / 2); // a slow first frame: a 10,000-task list redrawn
    frame();
    expect(await settled(painted)).toBe(false);
    frame();
    expect(await settled(painted)).toBe(true);
  });

  it('[UI-83] resolves at once on a hidden page, which paints nothing', async () => {
    const { win } = fakeFrames();
    expect(await settled(windowPainted(win, () => false, fakeTimers())())).toBe(true);
  });

  it('[UI-83] resolves after its wait on a page hidden while it waits, so the queue never stalls', async () => {
    const { win } = fakeFrames();
    const timers = fakeTimers();
    const painted = windowPainted(win, () => true, timers)();
    timers.advance(PAINT_WAIT_MS - 1);
    expect(await settled(painted)).toBe(false);
    timers.advance(1);
    expect(await settled(painted)).toBe(true);
  });
});
