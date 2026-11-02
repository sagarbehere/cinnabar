// [CMD-27] [CMD-44] "Clicking elsewhere" ends an edit in the list: the entry row, the row editor. It is heard as a press,
// not a blur: iOS moves no focus at a tap on empty space, so a field there is never blurred. A touch press is a tap only
// once it lifts: one that scrolls ends in `pointercancel` (R-205), and scrolling the list keeps the edit.
import { onBeforeUnmount, watch } from 'vue';
import { byMouse } from './press-kind';

/** The parts of a pointer event the check reads; `target` as `closest` sees it. */
export interface OutsidePress<E> {
  pointerId: number;
  pointerType: string;
  target: E | null;
}

/** Whether a press on `target` is outside: neither in the edit (`inside`) nor on its completion list, which is teleported to the body. */
export function pressedOutside<E extends { closest: (selector: string) => unknown }>(target: E | null, inside: (el: E) => boolean): boolean {
  return target !== null && !inside(target) && target.closest('.qe-list') === null;
}

/** A press outside, from the document's events: a mouse's ends the edit as it goes down; a finger's or a pen's when it lifts, not when it scrolls. */
export function outsidePresses<E extends { closest: (selector: string) => unknown }>(inside: (el: E) => boolean, ended: () => void) {
  let lifting: number | null = null; // a touch or pen press outside, still down: its pointer
  // R-351 (B-92's class): only that pointer's lift or cancel ends it; WebKit sends a mouse's after a tap
  return {
    down(e: OutsidePress<E>) {
      lifting = null;
      if (!pressedOutside(e.target, inside)) return;
      if (byMouse(e)) ended();
      else lifting = e.pointerId;
    },
    up(e: Pick<OutsidePress<E>, 'pointerId'>) {
      if (e.pointerId !== lifting) return;
      lifting = null;
      ended();
    },
    cancel(e: Pick<OutsidePress<E>, 'pointerId'>) {
      if (e.pointerId === lifting) lifting = null;
    },
    /** No press outside is held any more (the edit started or ended). */
    reset() {
      lifting = null;
    },
  };
}

/** While `active` holds, a press anywhere but `inside` runs `ended`, before the press's own handlers (a click on another row then saves the edit before selecting that row). */
export function usePressOutside(active: () => boolean, inside: (el: Element) => boolean, ended: () => void): void {
  const presses = outsidePresses(inside, ended);
  const down = (e: PointerEvent) => presses.down({ pointerId: e.pointerId, pointerType: e.pointerType, target: e.target as Element | null }); // a pointer event's target is an element
  const listen = (on: boolean) => {
    if (on) {
      document.addEventListener('pointerdown', down, true);
      document.addEventListener('pointerup', presses.up, true);
      document.addEventListener('pointercancel', presses.cancel, true);
    } else {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('pointerup', presses.up, true);
      document.removeEventListener('pointercancel', presses.cancel, true);
    }
  };
  watch(active, (on) => {
    presses.reset();
    listen(on);
  }, { immediate: true });
  onBeforeUnmount(() => listen(false));
}
