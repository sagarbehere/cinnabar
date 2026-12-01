// [UI-26] [UI-18] A row's press (`row-press.ts`), on a stand-in window and timers: Node's EventTarget and events.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRowPress, withKept } from './row-press';
import { DRAG_START_PX, LIFT_CLICK_MS, LONG_PRESS_MS, inputNow } from './timing';

afterEach(() => void vi.useRealTimers());

const WIDTH = 390;

function host(o: { phone?: boolean; finger?: boolean; selecting?: boolean; menuOpen?: boolean } = {}) {
  const win = new EventTarget();
  let next: { fn: () => void; ms: number } | null = null;
  const timers = {
    set: (fn: () => void, ms: number) => ((next = { fn, ms }), next),
    clear: (h: unknown) => void (h === next && (next = null)),
  };
  const swiped: [string, string][] = [];
  const swipedAt: { inputAt: number; pickedAt: number }[] = [];
  const drags: string[] = [];
  const menus: [string, EventTarget, { x: number; y: number }][] = [];
  const toggled: string[] = [];
  let pressed: string | null = null;
  const pressedAt: { id: string | null; x: number }[] = [];
  const press = createRowPress({
    win,
    timers,
    widthOf: () => WIDTH,
    phone: () => o.phone ?? true,
    finger: () => o.finger ?? false,
    selecting: () => o.selecting ?? false,
    menuOpen: () => o.menuOpen ?? false,
    swiped: (key, way, at) => void (swiped.push([key, way]), swipedAt.push(at)),
    menu: (key, target, at) => void menus.push([key, target, at]),
    toggle: (key) => void toggled.push(key),
    intent: {
      press: (id, at) => (pressedAt.push({ id, x: at.x }), (pressed = id), id !== null),
      move: () => (pressed !== null && drags.push(pressed), pressed !== null),
      release: () => void (pressed = null),
    },
  });
  const pointer = (type: string, x: number, y = 100, pointerId = 1) =>
    Object.assign(new Event(type, { cancelable: true }), {
      clientX: x,
      clientY: y,
      isPrimary: true,
      button: 0,
      pointerId,
    }) as unknown as PointerEvent;
  /** The press a row hears, not dispatched: its target answers `closest` (no control under it). */
  const target = { closest: () => null };
  const downAt = (x: number, pointerType = 'mouse') =>
    ({
      timeStamp: 1234,
      pointerId: 1,
      clientX: x,
      clientY: 100,
      isPrimary: true,
      button: 0,
      pointerType,
      target,
    }) as unknown as PointerEvent;
  /** A touch's move on the list: whether the press kept it from the page's scroll. */
  const touchMoveStopped = () => {
    const move = new Event('touchmove', { cancelable: true });
    press.touchMove(move);
    return move.defaultPrevented;
  };
  /** A press on row `key` at x = 100, moved across by `dx`, then let go; `held` runs between the touch-down and the moves. */
  const swipeBy = (dx: number, key = 'a', held?: () => void) => {
    press.down(downAt(100), key, key);
    held?.();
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
  return {
    press,
    win,
    pressedAt,
    swiped,
    swipedAt,
    drags,
    menus,
    toggled,
    target,
    touchMoveStopped,
    swipeBy,
    clickSwallowed,
    pointer,
    downAt,
    fire: () => {
      const n = next;
      next = null;
      n?.fn();
    },
    pending: () => next?.ms ?? null,
  };
}

describe('a press on a row (ADR 173 decision 3)', () => {
  it('[UI-26] R-316, D96: in the desktop’s arrangement with a mouse as the main pointer, a finger’s or a pen’s press never drags (it scrolls); a mouse’s or a trackpad’s does', () => {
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

  it('[CMD-33] ADR 242: a swipe carries when its finger went down and when that was handled, picking its row, for the app’s click guard', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const h = host();
    const picked = inputNow();
    h.swipeBy(WIDTH / 2, 'a', () => vi.advanceTimersByTime(300)); // the touch-down handled now; let go 300 ms later
    expect(h.swipedAt).toEqual([{ inputAt: 1234, pickedAt: picked }]);
  });

  it("[UI-26] R-351 (B-92's class): another pointer's move and lift (WebKit's mouse after a tap) neither swipe the row nor end the finger's press", () => {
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

describe('a finger lifts a row (ADR 191)', () => {
  it('[UI-26] [UI-50] on the phone a finger held still lifts the row; let go without moving, the menu opens at the press’s point, and the lift’s click is no tap', () => {
    const h = host();
    h.press.down(h.downAt(100, 'touch'), 'a', 'a');
    expect([h.pending(), h.press.lifted.value]).toEqual([LONG_PRESS_MS, null]);
    h.fire();
    expect([h.press.lifted.value, h.press.underFinger.value, h.menus]).toEqual(['a', 'a', []]); // no menu while under a finger: it opens at the lift, never to go again
    h.win.dispatchEvent(h.pointer('pointerup', 101));
    expect(h.menus).toEqual([['a', h.target, { x: 100, y: 100 }]]); // the lifted row's key: its selection waits for it (B-149)
    expect([h.press.lifted.value, h.press.underFinger.value, h.drags, h.swiped]).toEqual([null, null, [], []]);
    expect(h.clickSwallowed()).toBe(true);
  });

  it('[UI-18] once lifted, a move past DRAG_START_PX drags as the mouse’s does; the row stays under the finger, its touch’s moves kept from the scroll, until its own pointer lets go', () => {
    const h = host();
    h.press.down(h.downAt(100, 'touch'), 'a', 'a');
    expect(h.touchMoveStopped()).toBe(false); // before the lift: the list's scroll
    h.fire();
    expect(h.touchMoveStopped()).toBe(true);
    h.win.dispatchEvent(h.pointer('pointermove', 100, 100 + DRAG_START_PX));
    expect([h.drags, h.press.lifted.value, h.press.underFinger.value]).toEqual([['a'], null, 'a']); // the drag's marks take over from the raised row
    expect(h.touchMoveStopped()).toBe(true);
    h.win.dispatchEvent(h.pointer('pointerup', 100, 300, 2)); // another pointer's lift: still under a finger
    expect(h.press.underFinger.value).toBe('a');
    h.win.dispatchEvent(h.pointer('pointerup', 100, 300));
    expect([h.press.underFinger.value, h.touchMoveStopped(), h.menus]).toEqual([null, false, []]); // the drag's drop is `drag-pointer.ts`'s: no menu
  });

  it('[UI-26] before the lift a move gives way (across, a swipe; along, a scroll) and nothing lifts after; a cancelled lifted press opens nothing', () => {
    const along = host();
    along.press.down(along.downAt(100, 'touch'), 'a', 'a');
    along.win.dispatchEvent(along.pointer('pointermove', 100, 100 + DRAG_START_PX));
    expect(along.pending()).toBeNull();
    const across = host();
    across.press.down(across.downAt(100, 'touch'), 'a', 'a');
    across.win.dispatchEvent(across.pointer('pointermove', 100 + WIDTH / 2));
    expect(across.pending()).toBeNull();
    across.win.dispatchEvent(across.pointer('pointerup', 100 + WIDTH / 2));
    expect(across.swiped).toEqual([['a', 'right']]);
    const cancelled = host();
    cancelled.press.down(cancelled.downAt(100, 'touch'), 'a', 'a');
    cancelled.fire();
    cancelled.win.dispatchEvent(cancelled.pointer('pointercancel', 100));
    expect([cancelled.press.lifted.value, cancelled.press.underFinger.value, cancelled.menus, cancelled.drags]).toEqual(
      [null, null, [], []],
    );
  });

  it('[UI-26] D96: a mouse’s press never lifts, on the phone either; in the desktop’s arrangement a finger’s lifts only where the main pointer is a finger', () => {
    const mouse = host();
    mouse.press.down(mouse.downAt(100, 'mouse'), 'a', 'a');
    expect(mouse.pending()).toBeNull();
    const fingerMain = host({ phone: false, finger: true });
    fingerMain.press.down(fingerMain.downAt(100, 'touch'), 'a', 'a');
    expect(fingerMain.pending()).toBe(LONG_PRESS_MS);
    fingerMain.fire();
    fingerMain.win.dispatchEvent(fingerMain.pointer('pointermove', 100, 100 + 2 * DRAG_START_PX));
    expect(fingerMain.drags).toEqual(['a']);
    const mouseMain = host({ phone: false, finger: false });
    mouseMain.press.down(mouseMain.downAt(100, 'touch'), 'a', 'a');
    expect(mouseMain.pending()).toBeNull(); // its long-press is the menu's own (`long-press.ts`)
  });

  it('[UI-50] a finger’s press on a task row is the row’s to hold, so the menu’s long-press leaves it; a mouse’s, or one outside the rows, is the menu’s', () => {
    const h = host();
    const inRow = { closest: (q: string) => (q === '[role=treeitem]' ? {} : null) } as unknown as EventTarget;
    const press = (pointerType: string, target: EventTarget) => ({
      pointerId: 1,
      pointerType,
      isPrimary: true,
      button: 0,
      clientX: 0,
      clientY: 0,
      target,
    });
    expect(h.press.holdsOwn(press('touch', inRow))).toBe(true);
    expect(h.press.holdsOwn(press('mouse', inRow))).toBe(false);
    expect(h.press.holdsOwn(press('touch', h.target as unknown as EventTarget))).toBe(false); // a heading's
    expect(host({ phone: false, finger: false }).press.holdsOwn(press('touch', inRow))).toBe(false); // the desktop's, a mouse the main pointer
  });

  it('[UI-69] review F1 of b6bb2ac: under a finger in the desktop’s arrangement a press still marks where it went down, as one that may not drag, so a tap there may open the row editor', () => {
    const h = host({ phone: false, finger: true });
    h.press.down(h.downAt(140, 'touch'), 'a', 'a');
    expect(h.pressedAt).toEqual([{ id: null, x: 140 }]);
  });

  it('[UI-85] in the selection mode a lifted row let go is toggled as a tap does, with no menu; moved, it drags', () => {
    const h = host({ selecting: true });
    h.press.down(h.downAt(100, 'touch'), 'a', 'a');
    h.fire();
    h.win.dispatchEvent(h.pointer('pointerup', 100));
    expect([h.toggled, h.menus, h.clickSwallowed()]).toEqual([['a'], [], true]);
    h.press.down(h.downAt(100, 'touch'), 'b', 'b');
    h.fire();
    h.win.dispatchEvent(h.pointer('pointermove', 100, 100 + DRAG_START_PX));
    expect(h.drags).toEqual(['b']);
  });
});

describe('a row under a finger stays drawn (ADR 191)', () => {
  it('[UI-18] the list draws the row under a finger among the rows in view, in order, once; none, or one in view, changes nothing', () => {
    expect(withKept([10, 11, 12], 3)).toEqual([3, 10, 11, 12]);
    expect(withKept([10, 11, 12], 40)).toEqual([10, 11, 12, 40]);
    expect(withKept([10, 11, 12], 11)).toEqual([10, 11, 12]);
    expect(withKept([10, 11, 12], -1)).toEqual([10, 11, 12]);
  });
});
