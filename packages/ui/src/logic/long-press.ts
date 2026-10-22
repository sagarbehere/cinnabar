// [UI-50] [UI-57] [UI-63] R-206: a long-press on a touch screen acts as a right-click does. iOS fires no `contextmenu` at a
// long-press, so the menu's own long-press (Reka's) would open it for whatever was selected before; this sends the pressed
// element the `contextmenu` a right-click sends, at the press's point, so the caller's handler selects the row there (or
// refuses it, outside the rows) and the menu opens as for a mouse.
import { LONG_PRESS_MS, LONG_PRESS_SLOP_PX, type Timers } from './timing';

/** The parts of a pointer event a long-press reads. */
export interface Press {
  pointerType: string;
  isPrimary: boolean;
  clientX: number;
  clientY: number;
  target: EventTarget | null;
}

/** A long-press on a touch or pen press: `down`, `move`, `up` from the trigger's pointer events, `native` when the browser sent its own `contextmenu` (Android: then nothing more is sent). */
export function longPressAsRightClick(timers: Timers, rightClick: (target: EventTarget, x: number, y: number) => void) {
  let held: { target: EventTarget; x: number; y: number; timer: unknown } | null = null;
  const cancel = () => {
    if (held) timers.clear(held.timer);
    held = null;
  };
  return {
    down: (e: Press) => {
      cancel();
      if (e.pointerType === 'mouse' || !e.isPrimary || !e.target) return;
      const press = { target: e.target, x: e.clientX, y: e.clientY };
      held = { ...press, timer: timers.set(() => {
        held = null;
        rightClick(press.target, press.x, press.y);
      }, LONG_PRESS_MS) };
    },
    move: (e: Press) => {
      if (held && Math.hypot(e.clientX - held.x, e.clientY - held.y) > LONG_PRESS_SLOP_PX) cancel(); // a scroll or a drag
    },
    up: cancel,
    native: cancel,
  };
}

/** The `contextmenu` a right-click sends, at a point, on the pressed element. */
export function sendRightClick(target: EventTarget, x: number, y: number): void {
  target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
}
