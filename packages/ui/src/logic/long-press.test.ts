import { describe, expect, it } from 'vitest';
import { holdToLift, longPressAsRightClick, rightClickWhenReady, type Press } from './long-press';
import { DRAG_START_PX, LONG_PRESS_MS } from './timing';

/** Timers a test runs by hand. */
function fakeTimers() {
  let next: { fn: () => void; ms: number } | null = null;
  return {
    timers: {
      set: (fn: () => void, ms: number) => ((next = { fn, ms }), next),
      clear: (h: unknown) => void (h === next && (next = null)),
    },
    fire: () => {
      const n = next;
      next = null;
      n?.fn();
    },
    pending: () => next?.ms ?? null,
  };
}

const row = {} as EventTarget;
const touch = (x = 10, y = 10, more: Partial<Press> = {}): Press => ({
  pointerId: 1,
  pointerType: 'touch',
  isPrimary: true,
  button: 0,
  clientX: x,
  clientY: y,
  target: row,
  ...more,
});

describe('a long-press acts as a right-click (R-206)', () => {
  it('[UI-50] a touch or pen press held LONG_PRESS_MS sends the pressed element a right-click at its point', () => {
    const t = fakeTimers();
    const sent: [EventTarget, number, number][] = [];
    const press = longPressAsRightClick(t.timers, (...a) => void sent.push(a));
    press.down(touch(30, 40));
    expect(t.pending()).toBe(LONG_PRESS_MS);
    t.fire();
    expect(sent).toEqual([[row, 30, 40]]);
    press.down(touch(5, 5, { pointerType: 'pen' }));
    t.fire();
    expect(sent).toHaveLength(2);
  });

  it('[UI-50] nothing for a mouse (its right-click is its own), a second finger, a press let go, moved as far as a drag starts, answered by the browser first, or whose trigger went', () => {
    const t = fakeTimers();
    const sent: unknown[] = [];
    const press = longPressAsRightClick(t.timers, () => void sent.push(1));
    press.down(touch(0, 0, { pointerType: 'mouse' }));
    press.down(touch(0, 0, { isPrimary: false }));
    expect(t.pending()).toBeNull();
    const native = () => ({ preventDefault: () => undefined, stopImmediatePropagation: () => undefined });
    for (const end of [
      () => press.up({ pointerId: 1 }),
      () => press.move(touch(0, DRAG_START_PX)),
      () => press.native(native()),
      () => press.dispose(),
    ]) {
      press.down(touch(0, 0));
      end();
      t.fire();
    }
    press.down(touch(0, 0));
    press.move(touch(0, DRAG_START_PX - 1)); // less than a drag's start is still a long-press
    t.fire();
    expect(sent).toHaveLength(1);
  });

  it("[UI-50] B-92: another pointer's move or lift (WebKit's mouse after a tap, at the tapped point) leaves the finger's press held", () => {
    const t = fakeTimers();
    const sent: unknown[] = [];
    const press = longPressAsRightClick(t.timers, () => void sent.push(1));
    press.down(touch(200, 200));
    press.move(touch(0, 0, { pointerId: 2, pointerType: 'mouse' }));
    press.up({ pointerId: 2 });
    t.fire();
    expect(sent).toHaveLength(1);
    // fired and still held: another pointer's lift doesn't end it, so the browser's own right-click is still swallowed (review F2 of f6bf586)
    press.up({ pointerId: 2 });
    let swallowed = false;
    press.native({ preventDefault: () => void (swallowed = true), stopImmediatePropagation: () => undefined });
    expect(swallowed).toBe(true);
    press.up({ pointerId: 1 });
  });

  it("[UI-50] the browser's own right-click after ours, while the press is held, reaches no caller, even one on the same element; after the lift it does (review F1 of 2730c1c and of 2130fce)", () => {
    const t = fakeTimers();
    const element = new EventTarget(); // the trigger's own element, as the sidebar's nav is
    const heard: string[] = [];
    const press = longPressAsRightClick(t.timers, () => void heard.push('ours'));
    element.addEventListener('contextmenu', (e) => press.native(e)); // the menu's handler, first
    element.addEventListener('contextmenu', () => void heard.push('caller'));
    press.down(touch(0, 0));
    t.fire();
    element.dispatchEvent(new Event('contextmenu', { cancelable: true }));
    expect(heard).toEqual(['ours']);
    press.up({ pointerId: 1 });
    element.dispatchEvent(new Event('contextmenu', { cancelable: true })); // a right-click after the lift is the person's own
    expect(heard).toEqual(['ours', 'caller']);
  });
});

describe('a finger’s hold lifts a row (ADR 191)', () => {
  it('[UI-50] a press the trigger’s content holds itself (a task row under a finger) gets no right-click from here; others still do', () => {
    const t = fakeTimers();
    const sent: unknown[] = [];
    const own = {} as EventTarget;
    const press = longPressAsRightClick(
      t.timers,
      () => void sent.push(1),
      (e) => e.target === own,
    );
    press.down(touch(0, 0, { target: own }));
    expect(t.pending()).toBeNull();
    press.down(touch(0, 0));
    t.fire();
    expect(sent).toEqual([1]);
  });

  it('[UI-26] held still LONG_PRESS_MS it lifts, once; a move under DRAG_START_PX keeps the hold; the press’s end says whether it had lifted', () => {
    const t = fakeTimers();
    const lifts: number[] = [];
    const hold = holdToLift(t.timers, { x: 0, y: 0 }, () => void lifts.push(1));
    hold.move({ x: DRAG_START_PX - 1, y: 0 });
    expect([t.pending(), hold.isLifted()]).toEqual([LONG_PRESS_MS, false]);
    t.fire();
    expect([lifts, hold.isLifted()]).toEqual([[1], true]);
    hold.move({ x: 0, y: 3 * DRAG_START_PX }); // after the lift a move is the drag's, the caller's: still lifted
    expect(hold.isLifted()).toBe(true);
    expect([hold.end(), hold.isLifted(), hold.end()]).toEqual([true, false, false]);
  });

  it('[UI-26] a move past DRAG_START_PX before the lift, or the press’s end, gives way: nothing lifts after', () => {
    for (const giveWay of [
      (h: ReturnType<typeof holdToLift>) => h.move({ x: 0, y: DRAG_START_PX }),
      (h: ReturnType<typeof holdToLift>) => void h.end(),
    ]) {
      const t = fakeTimers();
      const lifts: number[] = [];
      const hold = holdToLift(t.timers, { x: 0, y: 0 }, () => void lifts.push(1));
      giveWay(hold);
      expect(t.pending()).toBeNull();
      t.fire();
      expect([lifts, hold.isLifted(), hold.end()]).toEqual([[], false, false]);
    }
  });
});

describe('a long-press’s right-click once its row is ready (B-149)', () => {
  const settle = () => new Promise((r) => setTimeout(r, 0));

  it('[UI-50] [UI-83] sent only once `ready` resolves; with none, at once', async () => {
    const sent: unknown[] = [];
    const later = rightClickWhenReady((...a) => void sent.push(a));
    let paint = () => {};
    later.send(new Promise<void>((r) => (paint = r)), row, 3, 4);
    await settle();
    expect(sent).toEqual([]); // the row still painting: no menu yet
    paint();
    await settle();
    expect(sent).toEqual([[row, 3, 4]]);
    later.send(undefined, row, 5, 6);
    expect(sent).toHaveLength(2);
  });

  it('[UI-50] a new press before it is ready drops it (review F2 of 0c83fd5): a tap elsewhere, a scroll', async () => {
    const sent: unknown[] = [];
    const later = rightClickWhenReady((...a) => void sent.push(a));
    const win = new EventTarget() as unknown as Window;
    const stop = later.listen(win);
    let paint = () => {};
    later.send(new Promise<void>((r) => (paint = r)), row, 3, 4);
    win.dispatchEvent(new Event('pointerdown'));
    paint();
    await settle();
    expect(sent).toEqual([]);
    stop();
    later.send(new Promise<void>((r) => (paint = r)), row, 3, 4);
    win.dispatchEvent(new Event('pointerdown')); // no longer heard
    paint();
    await settle();
    expect(sent).toEqual([[row, 3, 4]]);
  });
});
