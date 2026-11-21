// [UI-50] [UI-57] [UI-63] R-206: a long-press on a touch screen acts as a right-click does. iOS fires no `contextmenu` at a
// long-press, so the menu's own long-press (Reka's) would open it for whatever was selected before; this sends the pressed
// element the `contextmenu` a right-click sends, at the press's point, so the caller's handler selects the row there (or
// refuses it, outside the rows) and the menu opens as for a mouse.
import { LONG_PRESS_MS, movedPast, type Point, type Timers } from './timing';
import { byMouse, ownPointer } from './press-kind';

/** The parts of a pointer event a long-press reads. */
export interface Press {
  pointerId: number;
  pointerType: string;
  isPrimary: boolean;
  button: number;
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
 * `holdsOwn`: a press the trigger's content holds itself (ADR 191: a task row under a finger lifts, and opens the menu on its
 * lift), which this leaves alone.
 * Not covered: a browser that sends its own right-click after the lift (a Windows touch screen or pen) gets a second one
 * through; swallowing it would need to tell it from a keyboard's right-click (Shift+F10), which must go through.
 */
export function longPressAsRightClick(
  timers: Timers,
  rightClick: (target: EventTarget, x: number, y: number) => void,
  holdsOwn: (e: Press) => boolean = () => false,
) {
  /** B-92, R-357: the pressing pointer, while its press is down; another's move, lift or cancel leaves the press alone. */
  const pointer = ownPointer();
  let held: { x: number; y: number; timer: unknown } | null = null;
  let sent = false; // ours has fired, and this pointer's press is still down
  const cancel = () => {
    if (held) timers.clear(held.timer);
    held = null;
  };
  const end = () => {
    cancel();
    sent = false;
    pointer.forget();
  };
  return {
    down: (e: Press) => {
      end();
      if (byMouse(e) || !e.isPrimary || !e.target || holdsOwn(e)) return; // ADR 191: a task row under a finger lifts instead (`holdToLift`)
      const press = { target: e.target, x: e.clientX, y: e.clientY };
      pointer.hold(e);
      held = {
        x: press.x,
        y: press.y,
        timer: timers.set(() => {
          held = null;
          sent = true;
          rightClick(press.target, press.x, press.y);
        }, LONG_PRESS_MS),
      };
    },
    // B-92: only the pressing pointer's own move, lift or cancel ends it. WebKit sends a mouse's move after a tap, at the
    // tapped point, while a finger is held: taken as the finger's, it cancelled every long-press after a first tap.
    move: (e: Press) => {
      if (held && pointer.owns(e) && movedPast(held, { x: e.clientX, y: e.clientY })) cancel(); // a drag or a scroll
    },
    up: (e: Pick<Press, 'pointerId'>) => {
      if (pointer.owns(e)) end(); // after ours fired, its own pointer's lift too (review F2 of f6bf586)
    },
    // stopImmediatePropagation: a caller's handler can sit on the trigger's own element (the sidebar's `nav`), past stopPropagation's reach
    native: (e: Pick<Event, 'preventDefault' | 'stopImmediatePropagation'>) => {
      if (sent) {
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

/**
 * [UI-50] [UI-83] B-149: a long-press's right-click, sent once `ready` has resolved (its caller's row selected and, on the
 * phone, painted so), so iOS's back-swipe picture under the menu marks the row it opened on; with no `ready`, at once.
 * `ready` never rejects (the store's queue reports a failed job and resolves). A new press meanwhile (a tap on another
 * row, a scroll) `drop`s it: the menu never opens late over what the person went on to do (review F2 of 0c83fd5).
 */
export function rightClickWhenReady(send: (target: EventTarget, x: number, y: number) => void = sendRightClick) {
  let pending = 0; // a counter: the press whose right-click may still be sent
  return {
    send(ready: Promise<void> | undefined, target: EventTarget, x: number, y: number) {
      const mine = ++pending;
      if (!ready) return send(target, x, y);
      // eslint-disable-next-line @typescript-eslint/no-floating-promises -- `ready` is the store's queue's, which reports a failed job and resolves (`Runner.enqueue`): it never rejects; the caller is a pointer event's handler, with nothing to await it
      void ready.then(() => mine === pending && send(target, x, y));
    },
    drop,
    /** Drops it on any new press in `win` (heard first, in the capture phase); returns how to stop. */
    listen(win: Pick<Window, 'addEventListener' | 'removeEventListener'>) {
      const capture = { capture: true }; // an object, not `true`: Node's EventTarget (the unit tests') removes only that form
      win.addEventListener('pointerdown', drop, capture);
      return () => win.removeEventListener('pointerdown', drop, capture);
    },
  };
  function drop() {
    pending++;
  }
}

/**
 * [UI-26] [UI-18] ADR 191: a finger's press on a task row, on the phone and wherever the main pointer is a finger. Held
 * still LONG_PRESS_MS it lifts (`lifted`, drawn raised); a move past DRAG_START_PX before then gives way (a swipe or a
 * scroll: the same `movedPast` as the swipe's, so one press is never both). What a lifted press becomes (a drag on a
 * move, the menu or a tap on its lift) is the caller's: this owns the one timing, the hold.
 */
export function holdToLift(timers: Timers, from: Point, lifted: () => void) {
  let stage: 'holding' | 'lifted' | 'over' = 'holding';
  const timer = timers.set(() => {
    stage = 'lifted';
    lifted();
  }, LONG_PRESS_MS);
  return {
    /** A move of the press: before the lift, one past DRAG_START_PX ends the hold. */
    move(at: Point) {
      if (stage === 'holding' && movedPast(from, at)) end();
    },
    isLifted: () => stage === 'lifted',
    /** The press ends (let go, cancelled, or a drag took it): whether it was lifted. */
    end,
  };
  function end(): boolean {
    timers.clear(timer);
    const was = stage === 'lifted';
    stage = 'over';
    return was;
  }
}
