// [UI-50] B-107: a press outside an open menu or popover only closes it, as on iOS and macOS. Reka closes such a layer at
// a mouse's press, which turns the page's pointer events back on, so the click that follows reached the row under it;
// under a finger it closes at the tap's click, which the iPhone delivers to what the tap landed on though the open menu
// turns the page's pointer events off: either way another row's circle completed its task, a row opened its screen.
import { onBeforeUnmount, watch } from 'vue';
import { liftClickSwallower, type LiftHost } from './lift-click';
import { windowTimers } from './timing';

/** The parts of a pointer event the check reads; `target` as `closest` sees it. */
export interface LayerPress<E> {
  pointerId: number;
  target: E | null;
  stopPropagation: () => void;
}

/** Any open menu, popover or dialog Reka draws carries this; a press on one of them is inside (a submenu, a picker it opened). */
const LAYER = '[data-dismissable-layer]';

/**
 * A press outside every open layer closes the layer as it goes down, and goes no further: neither its press nor its lift
 * reaches what it landed on (no row selected, no long-press or drag started), and the click its lift sends goes nowhere
 * (`liftClickSwallower`). Only that pointer's lift or cancel ends the press (R-351: WebKit sends a mouse's events after a
 * tap); a finger's that scrolls ends in `pointercancel`, sending no click.
 */
export function dismissOnPressOutside<E extends { closest: (selector: string) => unknown }>(d: LiftHost & { close: () => void }) {
  const swallow = liftClickSwallower(d);
  let lifting: number | null = null;
  const capture = { capture: true }; // the object form: Node's EventTarget (the tests' window) matches no boolean `true` on removal
  const idOf = (e: Event) => (e as PointerEvent).pointerId; // heard only as pointerup and pointercancel
  const up = (e: Event) => {
    if (idOf(e) !== lifting) return;
    e.stopPropagation();
    forget();
    swallow.start();
  };
  const cancel = (e: Event) => {
    if (idOf(e) === lifting) forget();
  };
  function forget() {
    lifting = null;
    d.win.removeEventListener('pointerup', up, capture);
    d.win.removeEventListener('pointercancel', cancel, capture);
  }
  return {
    /** A press anywhere while the layer is open. */
    down(e: LayerPress<E>) {
      if (e.target === null || e.target.closest(LAYER) !== null) return;
      e.stopPropagation();
      forget();
      lifting = e.pointerId;
      d.win.addEventListener('pointerup', up, capture); // heard after the layer has gone, so not tied to its being open
      d.win.addEventListener('pointercancel', cancel, capture);
      d.close();
    },
    dispose() {
      forget();
      swallow.stop();
    },
  };
}

/** While `open` holds, a press outside the layer runs `close` and goes no further. */
export function useDismissOnPressOutside(open: () => boolean, close: () => void): void {
  const presses = dismissOnPressOutside<Element>({ win: window, timers: windowTimers, close });
  const down = (e: PointerEvent) => presses.down({ pointerId: e.pointerId, target: e.target as Element | null, stopPropagation: () => e.stopPropagation() }); // a pointer event's target is an element
  const listen = (on: boolean) => (on ? window.addEventListener('pointerdown', down, true) : window.removeEventListener('pointerdown', down, true));
  watch(open, listen, { immediate: true });
  onBeforeUnmount(() => {
    listen(false);
    presses.dispose();
  });
}
