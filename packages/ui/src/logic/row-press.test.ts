// [UI-26] [UI-18] A row's press (`row-press.ts`), on a stand-in window and timers: Node's EventTarget and events.
import { describe, expect, it } from 'vitest';
import { createRowPress } from './row-press';
import { LIFT_CLICK_MS } from './timing';

const WIDTH = 390;

function host(o: { phone?: boolean; selecting?: boolean; menuOpen?: boolean } = {}) {
  const win = new EventTarget();
  let next: { fn: () => void; ms: number } | null = null;
  const timers = { set: (fn: () => void, ms: number) => ((next = { fn, ms }), next), clear: (h: unknown) => void (h === next && (next = null)) };
  const swiped: [string, string][] = [];
  const drags: string[] = [];
  let pressed: string | null = null;
  const press = createRowPress({
    win, timers, widthOf: () => WIDTH,
    phone: () => o.phone ?? true, selecting: () => o.selecting ?? false, menuOpen: () => o.menuOpen ?? false,
    swiped: (key, way) => void swiped.push([key, way]),
    intent: { press: (id) => ((pressed = id), id !== null), move: () => (pressed !== null && drags.push(pressed), pressed !== null), release: () => void (pressed = null) },
  });
  const pointer = (type: string, x: number, y = 100, pointerId = 1) => Object.assign(new Event(type, { cancelable: true }), { clientX: x, clientY: y, isPrimary: true, button: 0, pointerId }) as unknown as PointerEvent;
  /** The press a row hears, not dispatched: its target answers `closest` (no control under it). */
  const downAt = (x: number, pointerType = 'mouse') => ({ pointerId: 1, clientX: x, clientY: 100, isPrimary: true, button: 0, pointerType, target: { closest: () => null } }) as unknown as PointerEvent;
  /** A press on row `key` at x = 100, moved across by `dx`, then let go. */
  const swipeBy = (dx: number, key = 'a') => {
    press.down(downAt(100), key, key);
    win.dispatchEvent(pointer('pointermove', 100 + dx / 2));
    win.dispatchEvent(pointer('pointermove', 100 + dx));
    win.dispatchEvent(pointer('pointerup', 100 + dx));
  };
  /** A click reaching the window: whether something stopped it there. */
  const clickSwallowed = () => {
    const click = new Event('click', { cancelable: true });
    win.dispatchEvent(click);
    return click.defaultPrevented;
  };
  return { press, win, swiped, drags, swipeBy, clickSwallowed, pointer, downAt, fire: () => { const n = next; next = null; n?.fn(); }, pending: () => next?.ms ?? null };
}

describe('a press on a row (ADR 173 decision 3)', () => {
  it('[UI-26] R-316, D96: in the desktop’s arrangement a finger’s or a pen’s press never drags (it scrolls); a mouse’s or a trackpad’s does', () => {
    const h = host({ phone: false });
    h.press.down(h.downAt(100, 'touch'), 'a', 'a');
    h.win.dispatchEvent(h.pointer('pointermove', 100, 160));
    h.win.dispatchEvent(h.pointer('pointerup', 100, 160));
    expect(h.drags).toEqual([]);
    h.press.down(h.downAt(100, 'pen'), 'a', 'a'); // an Apple Pencil: a finger's way too (review F5 of da621b1)
    h.win.dispatchEvent(h.pointer('pointermove', 100, 160));
    h.win.dispatchEvent(h.pointer('pointerup', 100, 160));
    expect(h.drags).toEqual([]);
    h.press.down(h.downAt(100, 'mouse'), 'a', 'a');
    h.win.dispatchEvent(h.pointer('pointermove', 100, 160));
    expect(h.drags).toEqual(['a']);
  });

  it('[UI-26] on the phone a swipe far enough runs its way on the row, and its lift’s click is swallowed, once', () => {
    const h = host();
    h.swipeBy(WIDTH / 2);
    expect(h.swiped).toEqual([['a', 'right']]);
    expect([h.clickSwallowed(), h.clickSwallowed()]).toEqual([true, false]);
  });

  it('[UI-26] R-351 (B-92\'s class): another pointer\'s move and lift (WebKit\'s mouse after a tap) neither swipe the row nor end the finger\'s press', () => {
    const h = host();
    h.press.down(h.downAt(100, 'touch'), 'a', 'a');
    h.win.dispatchEvent(h.pointer('pointermove', 100 + WIDTH, 100, 2));
    h.win.dispatchEvent(h.pointer('pointerup', 100 + WIDTH, 100, 2));
    h.win.dispatchEvent(h.pointer('pointercancel', 100, 100, 2)); // nor its cancel (review F2 of f2d39b4)
    expect(h.swiped).toEqual([]);
    h.win.dispatchEvent(h.pointer('pointermove', 100 + WIDTH / 4));
    h.win.dispatchEvent(h.pointer('pointermove', 100 + WIDTH / 2));
    h.win.dispatchEvent(h.pointer('pointerup', 100 + WIDTH / 2));
    expect(h.swiped).toEqual([['a', 'right']]); // the finger's own swipe still runs
  });

  it('[UI-26] a touch’s lift that sends no click doesn’t take a later one: the swallowing ends after LIFT_CLICK_MS, or at the next press anywhere (review N1 of 27a6765)', () => {
    const h = host();
    h.swipeBy(-WIDTH / 2);
    expect(h.pending()).toBe(LIFT_CLICK_MS);
    h.fire();
    expect(h.clickSwallowed()).toBe(false); // a later tap or a key's click on the + or the bar
    h.swipeBy(-WIDTH / 2);
    h.win.dispatchEvent(h.pointer('pointerdown', 10)); // a tap elsewhere, at once
    expect(h.clickSwallowed()).toBe(false);
  });

  it('[UI-26] [UI-85] [UI-50] nothing runs in the selection mode, nor once a long-press has opened the menu; a short swipe runs nothing and its lift is still no tap', () => {
    for (const o of [{ selecting: true }, { menuOpen: true }]) {
      const h = host(o);
      h.swipeBy(WIDTH / 2);
      expect(h.swiped, JSON.stringify(o)).toEqual([]);
    }
    const short = host();
    short.swipeBy(WIDTH / 4);
    expect([short.swiped, short.clickSwallowed()]).toEqual([[], true]);
    const tap = host();
    tap.swipeBy(2); // under DRAG_START_PX: a tap, whose click is the row's
    expect(tap.clickSwallowed()).toBe(false);
  });

  it('[UI-18] on the desktop the press goes to the drag’s tracker, and nothing swipes', () => {
    const h = host({ phone: false });
    h.press.down(h.downAt(100), 'a', 'a');
    h.win.dispatchEvent(h.pointer('pointermove', 300));
    expect([h.drags, h.swiped]).toEqual([['a'], []]);
  });
});
