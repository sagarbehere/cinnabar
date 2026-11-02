// [UI-18] [UI-26] A press on a row of the task list. On the desktop it may become a drag (`click-intent.ts` decides); in
// the phone's arrangement, which has no drag (Q93), it may become a swipe (`swipe.ts`), drawn across as it goes, except in
// the selection mode ([UI-85]). The window's moves are watched until the press ends.
import { onBeforeUnmount, shallowRef } from 'vue';
import { rowSwipe, type SwipeWay } from './swipe';
import { windowTimers, type Point } from './timing';
import { liftClickSwallower, type LiftHost } from './lift-click';
import { byMouse } from './press-kind';

export interface RowPressDeps {
  /** The list's press tracker (`createClickIntent`): a press that may become a drag, on the desktop. */
  intent: { press: (id: string | null, at: Point) => boolean; move: (at: Point, e: PointerEvent) => boolean; release: () => void };
  phone: () => boolean;
  selecting: () => boolean;
  /** [UI-50] Whether the row's menu is open (a long-press opened it): the press then swipes nothing. */
  menuOpen: () => boolean;
  /** A swipe let go far enough, on a row's key. */
  swiped: (key: string, way: SwipeWay) => void;
}

/** Where the press's moves are heard (the window), its timers, and a row's width (its box's). */
export interface PressHost extends LiftHost {
  widthOf: (e: PointerEvent) => number;
}

const at = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

export function createRowPress(d: RowPressDeps & PressHost) {
  /** The row drawn across by a swipe, and how far. */
  const swipe = shallowRef<{ key: string; offset: number } | null>(null);
  /** A press on the phone; `inert` in the selection mode, where a swipe neither moves the row nor does anything, and its lift is still no tap. */
  let swiping: { key: string; tracker: ReturnType<typeof rowSwipe>; inert: boolean } | null = null;

  const swallow = liftClickSwallower(d);
  /** R-351 (B-92's class): the pressing pointer; another's move, lift or cancel (WebKit's mouse after a tap) is no part of this press. */
  let pointer: number | null = null;
  const ours = (e: Event) => (e as PointerEvent).pointerId === pointer;

  /** A primary press on a row: on the desktop away from its controls; on the phone anywhere on it. */
  function down(e: PointerEvent, key: string, id: string) {
    if (d.phone()) {
      if (!e.isPrimary || e.button !== 0) return;
      swiping = { key, tracker: rowSwipe(at(e), d.widthOf(e)), inert: d.selecting() };
    } else {
      // R-316, D96: only a mouse's or a trackpad's press drags, on an iPad too; a finger's or a pen's scrolls (`touch-action`)
      const draggable = e.button === 0 && byMouse(e) && !(e.target as HTMLElement).closest('button, input, [role=checkbox]');
      if (!d.intent.press(draggable ? id : null, at(e))) return;
    }
    pointer = e.pointerId;
    d.win.addEventListener('pointermove', move);
    d.win.addEventListener('pointerup', lift);
    d.win.addEventListener('pointercancel', cancel); // R-205: a touch scroll ends the press in pointercancel
  }
  function move(e: Event) {
    if (!ours(e)) return;
    const p = e as PointerEvent;
    if (!swiping) {
      if (d.intent.move(at(p), p)) release();
      return;
    }
    const offset = swiping.tracker.move(at(p), d.menuOpen());
    swipe.value = offset === null || swiping.inert ? null : { key: swiping.key, offset };
  }
  function lift(e: Event) {
    if (!ours(e)) return;
    const done = swiping;
    release();
    if (!done) return;
    if (done.tracker.swiping()) swallow.start();
    const way = done.tracker.end();
    if (way && !done.inert) d.swiped(done.key, way);
  }
  function cancel(e: Event) {
    if (ours(e)) release();
  }
  /** The press ends: no drag and no swipe from it (a lift's swipe is `lift`'s). */
  function release() {
    pointer = null;
    swiping = null;
    swipe.value = null;
    d.intent.release();
    d.win.removeEventListener('pointermove', move);
    d.win.removeEventListener('pointerup', lift);
    d.win.removeEventListener('pointercancel', cancel);
  }

  return { down, swipe, dispose: () => (release(), swallow.stop()) };
}

/** The list's row press, on the window: ended when the list goes. */
export function useRowPress(d: RowPressDeps) {
  const press = createRowPress({ ...d, win: window, timers: windowTimers, widthOf: (e) => (e.currentTarget as HTMLElement).getBoundingClientRect().width });
  onBeforeUnmount(press.dispose);
  return press;
}
