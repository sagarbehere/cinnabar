// [UI-50] B-107: a press outside an open menu or popover only closes it, as on iOS and macOS. Reka closes such a layer at
// a mouse's press, which turns the page's pointer events back on, so the click that follows reached the row under it;
// under a finger it closes at the tap's click, which the iPhone delivers to what the tap landed on though the open menu
// turns the page's pointer events off: either way another row's circle completed its task, a row opened its screen.
import { onBeforeUnmount, watch } from 'vue';
import { liftClickSwallower, type LiftHost } from './lift-click';
import { windowTimers } from './timing';
import { ownPointer } from './press-kind';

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
export function dismissOnPressOutside<E extends { closest: (selector: string) => unknown }>(
  d: LiftHost & { close: () => void; inside?: (el: E) => boolean },
) {
  const inside = (el: E) => el.closest(LAYER) !== null || (d.inside?.(el) ?? false);
  const swallow = liftClickSwallower(d);
  const lifting = ownPointer();
  const capture = { capture: true }; // the object form: Node's EventTarget (the tests' window) matches no boolean `true` on removal
  const up = (e: Event) => {
    if (!lifting.owns(e)) return;
    e.stopPropagation();
    forget();
    swallow.start();
  };
  const cancel = (e: Event) => {
    if (lifting.owns(e)) forget();
  };
  function forget() {
    lifting.forget();
    d.win.removeEventListener('pointerup', up, capture);
    d.win.removeEventListener('pointercancel', cancel, capture);
  }
  return {
    /** A press anywhere while the layer is open. */
    down(e: LayerPress<E>) {
      if (e.target === null || inside(e.target)) return;
      e.stopPropagation();
      forget();
      lifting.hold(e);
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

/**
 * While `open` holds, a press outside the layer runs `close` and goes no further. `inside`: what else counts as the
 * layer's, outside every open layer (B-118: the phone's sheet's completion list, teleported to the body).
 */
export function useDismissOnPressOutside(
  open: () => boolean,
  close: () => void,
  inside?: (el: Element) => boolean,
): void {
  const presses = dismissOnPressOutside<Element>({
    win: window,
    timers: windowTimers,
    close,
    ...(inside ? { inside } : {}),
  });
  const down = (e: PointerEvent) =>
    presses.down({
      pointerId: e.pointerId,
      target: e.target as Element | null,
      stopPropagation: () => e.stopPropagation(),
    }); // a pointer event's target is an element
  const listen = (on: boolean) =>
    on ? window.addEventListener('pointerdown', down, true) : window.removeEventListener('pointerdown', down, true);
  watch(open, listen, { immediate: true });
  onBeforeUnmount(() => {
    listen(false);
    presses.dispose();
  });
}
