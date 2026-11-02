// [UI-18] [UI-26] A press on a row of the task list. On the desktop it may become a drag (`click-intent.ts` decides); in
// the phone's arrangement, which has no drag (Q93), it may become a swipe (`swipe.ts`), drawn across as it goes, except in
// the selection mode ([UI-85]). The window's moves are watched until the press ends.
import { onBeforeUnmount, shallowRef } from 'vue';
import { rowSwipe, type SwipeWay } from './swipe';
import { SWIPE_CLICK_MS, windowTimers, type Point, type Timers } from './timing';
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
export interface PressHost {
  win: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  timers: Timers;
  widthOf: (e: PointerEvent) => number;
}

const at = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

/**
 * A swipe's lift is no tap: the click it may send, on the row or a control in it (the checkbox, the chevron), goes nowhere
 * (review F3 of 8930167). A touch's lift often sends none, so the swallowing ends at the next press anywhere or
 * SWIPE_CLICK_MS after the lift, whichever comes first, never reaching a later tap or key (review N1 of 27a6765).
 */
function liftClickSwallower(d: Pick<PressHost, 'win' | 'timers'>) {
  let swallowing: unknown = null;
  const capture = { capture: true }; // the object form: Node's EventTarget (the tests' window) matches no boolean `true` on removal
  function swallowClick(e: Event) {
    e.stopPropagation();
    e.preventDefault();
    stop();
  }
  function stop() {
    if (swallowing === null) return;
    d.timers.clear(swallowing);
    swallowing = null;
    d.win.removeEventListener('click', swallowClick, capture);
    d.win.removeEventListener('pointerdown', stop, capture);
  }
  function start() {
    d.win.addEventListener('click', swallowClick, capture);
    d.win.addEventListener('pointerdown', stop, capture);
    swallowing = d.timers.set(stop, SWIPE_CLICK_MS);
  }
  return { start, stop };
}

export function createRowPress(d: RowPressDeps & PressHost) {
  /** The row drawn across by a swipe, and how far. */
  const swipe = shallowRef<{ key: string; offset: number } | null>(null);
  /** A press on the phone; `inert` in the selection mode, where a swipe neither moves the row nor does anything, and its lift is still no tap. */
  let swiping: { key: string; tracker: ReturnType<typeof rowSwipe>; inert: boolean } | null = null;

  const swallow = liftClickSwallower(d);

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
    d.win.addEventListener('pointermove', move);
    d.win.addEventListener('pointerup', lift, { once: true });
    d.win.addEventListener('pointercancel', release, { once: true }); // R-205: a touch scroll ends the press in pointercancel
  }
  function move(e: Event) {
    const p = e as PointerEvent;
    if (!swiping) {
      if (d.intent.move(at(p), p)) release();
      return;
    }
    const offset = swiping.tracker.move(at(p), d.menuOpen());
    swipe.value = offset === null || swiping.inert ? null : { key: swiping.key, offset };
  }
  function lift() {
    const done = swiping;
    release();
    if (!done) return;
    if (done.tracker.swiping()) swallow.start();
    const way = done.tracker.end();
    if (way && !done.inert) d.swiped(done.key, way);
  }
  /** The press ends: no drag and no swipe from it (a lift's swipe is `lift`'s). */
  function release() {
    swiping = null;
    swipe.value = null;
    d.intent.release();
    d.win.removeEventListener('pointermove', move);
    d.win.removeEventListener('pointerup', lift);
    d.win.removeEventListener('pointercancel', release);
  }

  return { down, swipe, dispose: () => (release(), swallow.stop()) };
}

/** The list's row press, on the window: ended when the list goes. */
export function useRowPress(d: RowPressDeps) {
  const press = createRowPress({ ...d, win: window, timers: windowTimers, widthOf: (e) => (e.currentTarget as HTMLElement).getBoundingClientRect().width });
  onBeforeUnmount(press.dispose);
  return press;
}
