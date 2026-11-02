// [CMD-27] [CMD-44] "Clicking elsewhere" ends an edit in the list: the entry row, the row editor. It is heard as a press,
// not a blur: iOS moves no focus at a tap on empty space, so a field there is never blurred. A touch press is a tap only
// once it lifts: one that scrolls ends in `pointercancel` (R-205), and scrolling the list keeps the edit.
import { onBeforeUnmount, watch } from 'vue';
import { byMouse } from './press-kind';

/** The parts of a pointer event the check reads; `target` as `closest` sees it. */
export interface OutsidePress<E> {
  pointerType: string;
  target: E | null;
}

/** Whether a press on `target` is outside: neither in the edit (`inside`) nor on its completion list, which is teleported to the body. */
export function pressedOutside<E extends { closest: (selector: string) => unknown }>(target: E | null, inside: (el: E) => boolean): boolean {
  return target !== null && !inside(target) && target.closest('.qe-list') === null;
}

/** A press outside, from the document's events: a mouse's ends the edit as it goes down; a finger's or a pen's when it lifts, not when it scrolls. */
export function outsidePresses<E extends { closest: (selector: string) => unknown }>(inside: (el: E) => boolean, ended: () => void) {
  let lifting = false; // a touch or pen press outside, still down
  return {
    down(e: OutsidePress<E>) {
      lifting = false;
      if (!pressedOutside(e.target, inside)) return;
      if (byMouse(e)) ended();
      else lifting = true;
    },
    up() {
      if (lifting) ended();
      lifting = false;
    },
    cancel() {
      lifting = false;
    },
  };
}

/** While `active` holds, a press anywhere but `inside` runs `ended`, before the press's own handlers (a click on another row then saves the edit before selecting that row). */
export function usePressOutside(active: () => boolean, inside: (el: Element) => boolean, ended: () => void): void {
  const presses = outsidePresses(inside, ended);
  const down = (e: PointerEvent) => presses.down({ pointerType: e.pointerType, target: e.target as Element | null }); // a pointer event's target is an element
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
    presses.cancel();
    listen(on);
  }, { immediate: true });
  onBeforeUnmount(() => listen(false));
}
