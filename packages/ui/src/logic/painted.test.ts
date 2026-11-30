import { describe, expect, it } from 'vitest';
import { fakeTimers } from '../testing';
import { windowPainted } from './painted';
import { PAINT_WAIT_MS, PICTURE_WAIT_MS } from './timing';

/** Animation frames a test runs one by one. */
function fakeFrames() {
  let queued: FrameRequestCallback[] = [];
  return {
    win: { requestAnimationFrame: (cb: FrameRequestCallback) => (queued.push(cb), queued.length) },
    frame: () => {
      const now = queued;
      queued = [];
      now.forEach((cb) => cb(0));
    },
  };
}
/** Whether `p` has resolved by now: a resolved promise answers before the next task. */
const settled = (p: Promise<void>) =>
  Promise.race([p.then(() => true), new Promise<boolean>((r) => setTimeout(() => r(false), 0))]);

describe('waiting for a paint (the iPhone check’s P2)', () => {
  it('[UI-83] resolves after the second frame, not the first, whose callbacks run before its paint, and iOS’s picture after it (the owner’s iPhone)', async () => {
    const { win, frame } = fakeFrames();
    const timers = fakeTimers();
    const painted = windowPainted(win, () => true, timers)();
    frame();
    expect(await settled(painted)).toBe(false);
    frame();
    expect(await settled(painted)).toBe(false); // painted; iOS's picture not yet taken
    timers.advance(PICTURE_WAIT_MS - 1);
    expect(await settled(painted)).toBe(false);
    timers.advance(1);
    expect(await settled(painted)).toBe(true);
  });

  it('[CMD-33] ADR 242: the paint alone (no picture) resolves right after the second frame', async () => {
    const { win, frame } = fakeFrames();
    const painted = windowPainted(win, () => true, fakeTimers())({ picture: false });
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
    timers.advance(PICTURE_WAIT_MS);
    expect(await settled(painted)).toBe(true);
  });

  it('[UI-83] resolves at once on a hidden page, which paints nothing', async () => {
    const { win } = fakeFrames();
    expect(await settled(windowPainted(win, () => false, fakeTimers())())).toBe(true);
  });

  it('[UI-83] a shown page waits past its wait for a frame slower than it (review F1 of da50404)', async () => {
    const { win, frame } = fakeFrames();
    const timers = fakeTimers();
    const painted = windowPainted(win, () => true, timers)();
    timers.advance(PAINT_WAIT_MS * 3);
    expect(await settled(painted)).toBe(false);
    frame();
    frame();
    timers.advance(PICTURE_WAIT_MS);
    expect(await settled(painted)).toBe(true);
  });

  it('[UI-83] resolves within its wait once the page is hidden while it waits, so the queue never stalls', async () => {
    const { win } = fakeFrames();
    const timers = fakeTimers();
    let shown = true;
    const painted = windowPainted(win, () => shown, timers)();
    timers.advance(PAINT_WAIT_MS);
    expect(await settled(painted)).toBe(false); // still shown: its frames will come
    shown = false;
    timers.advance(PAINT_WAIT_MS);
    expect(await settled(painted)).toBe(true);
  });

  it('[UI-83] a page hidden by its second frame resolves then: there is no picture to wait for', async () => {
    const { win, frame } = fakeFrames();
    let shown = true;
    const painted = windowPainted(win, () => shown, fakeTimers())();
    frame();
    shown = false;
    frame();
    expect(await settled(painted)).toBe(true);
  });
});
