// [UI-50] [UI-57] [UI-63] R-206: a long-press on a touch screen acts as a right-click does. iOS fires no `contextmenu` at a
// long-press, so the menu's own long-press (Reka's) would open it for whatever was selected before; this sends the pressed
// element the `contextmenu` a right-click sends, at the press's point, so the caller's handler selects the row there (or
// refuses it, outside the rows) and the menu opens as for a mouse.
import { LONG_PRESS_MS, movedPast, type Timers } from './timing';
import { byMouse } from './press-kind';

/** The parts of a pointer event a long-press reads. */
export interface Press {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  clientX: number;
  clientY: number;
  target: EventTarget | null;
}

/**
 * A long-press on a touch or pen press: `down`, `move`, `up` from the trigger's pointer events; `native(e)` for the browser's
 * own `contextmenu` (Android's long-press, a pen's button): before ours fires it is the right-click and ours is cancelled;
 * after, it is swallowed, so a caller hears one right-click (review F1 of 2730c1c, F1 of 2130fce). A press that moves DRAG_START_PX is a
 * drag or a scroll, not a long-press: the list's own test (`movedPast`, `timing.ts`), so one press is never both.
 * Another pointer's events (WebKit's mouse after a tap, B-92) leave the press alone.
 * Not covered: a browser that sends its own right-click after the lift (a Windows touch screen or pen) gets a second one
 * through; swallowing it would need to tell it from a keyboard's right-click (Shift+F10), which must go through.
 */
export function longPressAsRightClick(timers: Timers, rightClick: (target: EventTarget, x: number, y: number) => void) {
  let held: { id: number; x: number; y: number; timer: unknown } | null = null;
  let sent: number | null = null; // ours has fired, and this pointer's press is still down
  const cancel = () => {
    if (held) timers.clear(held.timer);
    held = null;
  };
  const end = () => {
    cancel();
    sent = null;
  };
  return {
    down: (e: Press) => {
      end();
      if (byMouse(e) || !e.isPrimary || !e.target) return;
      const press = { target: e.target, x: e.clientX, y: e.clientY };
      held = { id: e.pointerId, x: press.x, y: press.y, timer: timers.set(() => {
        held = null;
        sent = e.pointerId;
        rightClick(press.target, press.x, press.y);
      }, LONG_PRESS_MS) };
    },
    // B-92: only the pressing pointer's own move, lift or cancel ends it. WebKit sends a mouse's move after a tap, at the
    // tapped point, while a finger is held: taken as the finger's, it cancelled every long-press after a first tap.
    move: (e: Press) => {
      if (held && e.pointerId === held.id && movedPast(held, { x: e.clientX, y: e.clientY })) cancel(); // a drag or a scroll
    },
    up: (e: Pick<Press, 'pointerId'>) => {
      if (e.pointerId === (held?.id ?? sent)) end(); // after ours fired, its own pointer's lift too (review F2 of f6bf586)
    },
    // stopImmediatePropagation: a caller's handler can sit on the trigger's own element (the sidebar's `nav`), past stopPropagation's reach
    native: (e: Pick<Event, 'preventDefault' | 'stopImmediatePropagation'>) => {
      if (sent !== null) {
        e.preventDefault();
        e.stopImmediatePropagation();
      } else cancel();
    },
    /** When the trigger goes: a timer still running is cleared. */
    dispose: end,
  };
}

/** The `contextmenu` a right-click sends, at a point, on the pressed element. */
export function sendRightClick(target: EventTarget, x: number, y: number): void {
  target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: x, clientY: y }));
}
