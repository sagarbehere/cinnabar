// D96, review F5 of da621b1: what a press is made with, asked one way: a mouse's (a trackpad's too, which browsers report
// as a mouse) drags at once and right-clicks; a finger's or a pen's long-presses and scrolls the list, and drags only once
// a hold has lifted its row, on the phone and wherever the main pointer is a finger (ADR 191). The key glyphs ask another
// question (`key-hints.ts`: a finger or a pen hides them, a press of unknown kind keeps them).

import { movedPast, type Point } from './timing';

/** The press is a mouse's (or a trackpad's), not a finger's or a pen's. */
export const byMouse = (e: { pointerType: string }): boolean => e.pointerType === 'mouse';

/** A pointer event, or what a tracker reads of one. */
type Pointered = Event | { pointerId: number };
/** The pointer an event came from: the one place it is read (signature `hand-written-pointer-filter`). */
const idOf = (e: Pointered): number | undefined => (e as { pointerId?: number }).pointerId;

/**
 * R-351, R-357 (B-92's class): the one pointer a press, a hold or a drag follows. WebKit sends a mouse's move, lift and
 * cancel at a tapped point while a finger is held: taken as the finger's, they cancelled a long-press, swiped a row, or
 * could move and drop a finger's drag. Every tracker that hears the window's pointer events asks `owns` before acting.
 */
export function ownPointer() {
  let id: number | null = null;
  return {
    /** Follows the pointer of `e` from now on. */
    hold: (e: Pointered) => void (id = idOf(e) ?? null),
    /** Whether `e` is the followed pointer's (none is followed: no). */
    owns: (e: Pointered) => id !== null && idOf(e) === id,
    forget: () => void (id = null),
  };
}

/**
 * A press's moves, lift and cancel on the window (R-205: a touch scroll ends the press in pointercancel), heard from the
 * press's own pointer only: R-351 (B-92's class), another's move, lift or cancel (WebKit's mouse after a tap) is no part of
 * this press. `hold` starts hearing them from a press's pointer, `forget` stops. Only the events given are heard (R-525:
 * the lifted row hears its lift and cancel alone); `options` as `addEventListener` takes them (a layer's dismissal hears
 * them first, `capture`).
 */
export function pressListeners(
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  on: Partial<Record<'pointermove' | 'pointerup' | 'pointercancel', (e: Event) => void>>,
  options?: { capture: boolean },
) {
  const pointer = ownPointer();
  const each = Object.entries(on).map(([type, fn]) => [type, (e: Event) => void (pointer.owns(e) && fn?.(e))] as const);
  return {
    hold: (e: Pointered) => {
      pointer.hold(e);
      each.forEach(([type, fn]) => win.addEventListener(type, fn, options));
    },
    forget: () => {
      pointer.forget();
      each.forEach(([type, fn]) => win.removeEventListener(type, fn, options));
    },
  };
}

/**
 * [UI-18] [UI-115] A press that becomes a drag once it moves `DRAG_START_PX` from where it went down (R-519: the task row's
 * and the sidebar's, one rule): `move` gives what was pressed once, the first time it has moved far enough; a shorter press
 * stays a click.
 */
export function dragThreshold<T>() {
  let pressed: { item: T; at: Point } | null = null;
  return {
    press: (item: T | null, at: Point) => void (pressed = item === null ? null : { item, at }),
    /** What was pressed, the first time the press has moved far enough; else null. */
    move(at: Point): T | null {
      if (!pressed || !movedPast(pressed.at, at)) return null;
      const { item } = pressed;
      pressed = null;
      return item;
    },
    /** Whether a press is held that may still become a drag. */
    held: () => pressed !== null,
    release: () => void (pressed = null),
  };
}
