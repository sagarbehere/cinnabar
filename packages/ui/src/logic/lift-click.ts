// [UI-26] [UI-18] A lift that was no tap: a swipe's or a drag's end. The click it may send goes nowhere.
import { LIFT_CLICK_MS, type Timers } from './timing';

/** Where the lift's click is heard (the window) and the timers that end the swallowing. */
export interface LiftHost {
  win: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  timers: Timers;
}

/**
 * The click a lift may send, on the row, a control in it (the checkbox, the chevron) or a sidebar view under a drop, goes
 * nowhere (review F3 of 8930167). A touch's lift often sends none, so the swallowing ends at the next press anywhere or
 * LIFT_CLICK_MS after the lift, whichever comes first, never reaching a later tap or key (review N1 of 27a6765, R-326).
 */
export function liftClickSwallower(d: LiftHost) {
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
    swallowing = d.timers.set(stop, LIFT_CLICK_MS);
  }
  return { start, stop };
}
