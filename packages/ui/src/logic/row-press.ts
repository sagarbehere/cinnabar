// [UI-18] [UI-26] A press on a row of the task list. On the desktop it may become a drag (`click-intent.ts` decides); in
// the phone's arrangement, which has no drag (Q93), it may become a swipe (`swipe.ts`), drawn across as it goes, except in
// the selection mode ([UI-85]). The window's moves are watched until the press ends.
import { onBeforeUnmount, shallowRef } from 'vue';
import { rowSwipe, type SwipeWay } from './swipe';

interface Point {
  x: number;
  y: number;
}

export interface RowPressDeps {
  /** The list's press tracker (`createClickIntent`): a press that may become a drag, on the desktop. */
  intent: { press: (id: string | null, at: Point) => boolean; move: (at: Point, e: PointerEvent) => boolean; release: () => void };
  phone: () => boolean;
  selecting: () => boolean;
  /** A swipe let go far enough, on a row's key. */
  swiped: (key: string, way: SwipeWay) => void;
}

const at = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

export function useRowPress(d: RowPressDeps) {
  /** The row drawn across by a swipe, and how far. */
  const swipe = shallowRef<{ key: string; offset: number } | null>(null);
  /** A press on the phone; `inert` in the selection mode, where a swipe neither moves the row nor does anything, and its lift is still no tap. */
  let swiping: { key: string; tracker: ReturnType<typeof rowSwipe>; inert: boolean } | null = null;
  let swiped = false; // the press that just ended was a swipe: the click its lift sends isn't a tap

  /** A primary press on a row: on the desktop away from its controls; on the phone anywhere on it. */
  function down(e: PointerEvent, key: string, id: string) {
    swiped = false;
    if (d.phone()) {
      if (!e.isPrimary || e.button !== 0) return;
      swiping = { key, tracker: rowSwipe(at(e), (e.currentTarget as HTMLElement).getBoundingClientRect().width), inert: d.selecting() };
    } else {
      const draggable = e.button === 0 && !(e.target as HTMLElement).closest('button, input, [role=checkbox]');
      if (!d.intent.press(draggable ? id : null, at(e))) return;
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', lift, { once: true });
    window.addEventListener('pointercancel', release, { once: true }); // R-205: a touch scroll ends the press in pointercancel
  }
  function move(e: PointerEvent) {
    if (!swiping) {
      if (d.intent.move(at(e), e)) release();
      return;
    }
    const offset = swiping.tracker.move(at(e));
    swipe.value = offset === null || swiping.inert ? null : { key: swiping.key, offset };
  }
  function lift() {
    const done = swiping;
    release();
    if (!done) return;
    swiped = done.tracker.swiping();
    const way = done.tracker.end();
    if (way && !done.inert) d.swiped(done.key, way);
  }
  /** The press ends: no drag and no swipe from it (a lift's swipe is `lift`'s). */
  function release() {
    swiping = null;
    swipe.value = null;
    d.intent.release();
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', lift);
    window.removeEventListener('pointercancel', release);
  }
  onBeforeUnmount(release);

  /** Whether a click is the one a swipe's lift sent (once): it then selects and opens nothing. */
  function clickWasSwipe(): boolean {
    const was = swiped;
    swiped = false;
    return was;
  }

  return { down, swipe, clickWasSwipe };
}
