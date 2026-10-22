import { describe, expect, it } from 'vitest';
import { longPressAsRightClick, type Press } from './long-press';
import { DRAG_START_PX, LONG_PRESS_MS } from './timing';

/** Timers a test runs by hand. */
function fakeTimers() {
  let next: { fn: () => void; ms: number } | null = null;
  return { timers: { set: (fn: () => void, ms: number) => ((next = { fn, ms }), next), clear: (h: unknown) => void (h === next && (next = null)) }, fire: () => { const n = next; next = null; n?.fn(); }, pending: () => next?.ms ?? null };
}

const row = {} as EventTarget;
const touch = (x = 10, y = 10, more: Partial<Press> = {}): Press => ({ pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, target: row, ...more });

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
    const native = () => ({ preventDefault: () => undefined, stopPropagation: () => undefined });
    for (const end of [() => press.up(), () => press.move(touch(0, DRAG_START_PX)), () => press.native(native()), () => press.dispose()]) {
      press.down(touch(0, 0));
      end();
      t.fire();
    }
    press.down(touch(0, 0));
    press.move(touch(0, DRAG_START_PX - 1)); // less than a drag's start is still a long-press
    t.fire();
    expect(sent).toHaveLength(1);
  });

  it('[UI-50] the browser\'s own right-click after ours, while the press is held, is swallowed: the caller hears one (review F1 of 2730c1c)', () => {
    const t = fakeTimers();
    const press = longPressAsRightClick(t.timers, () => undefined);
    const event = () => {
      const e = { prevented: false, stopped: false, preventDefault: () => void (e.prevented = true), stopPropagation: () => void (e.stopped = true) };
      return e;
    };
    press.down(touch(0, 0));
    t.fire();
    const late = event();
    press.native(late);
    expect([late.prevented, late.stopped]).toEqual([true, true]);
    press.up();
    const next = event();
    press.native(next); // a right-click after the lift is the person's own
    expect([next.prevented, next.stopped]).toEqual([false, false]);
  });
});
