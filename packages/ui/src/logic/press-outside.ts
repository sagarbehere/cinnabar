// [CMD-27] [CMD-44] "Clicking elsewhere" ends an edit in the list: the entry row, the row editor; and closes a view editor's
// value box's completion list ([UI-97], R-371). It is heard as a press,
// not a blur: iOS moves no focus at a tap on empty space, so a field there is never blurred. A touch press is a tap only
// once it lifts: one that scrolls ends in `pointercancel` (R-205), and scrolling the list keeps the edit.
import { onBeforeUnmount, watch } from 'vue';
import { useDismissOnPressOutside } from './layer-dismiss';
import { byMouse, ownPointer } from './press-kind';

/** The parts of a pointer event the check reads; `target` as `closest` sees it. */
export interface OutsidePress<E> {
  pointerId: number;
  pointerType: string;
  target: E | null;
}

/** [CMD-43] Whether `el` is in an edit's completion list: the edit's own, though teleported to the body (B-118: the one answer). */
export const inCompletionList = (el: { closest: (selector: string) => unknown }): boolean =>
  el.closest('.qe-list') !== null;

/** Whether a press on `target` is outside: neither in the edit (`inside`) nor on its completion list. */
export function pressedOutside<E extends { closest: (selector: string) => unknown }>(
  target: E | null,
  inside: (el: E) => boolean,
): boolean {
  return target !== null && !inside(target) && !inCompletionList(target);
}

/** A press outside, from the document's events: a mouse's ends the edit as it goes down; a finger's or a pen's when it lifts, not when it scrolls. */
export function outsidePresses<E extends { closest: (selector: string) => unknown }>(
  inside: (el: E) => boolean,
  ended: () => void,
) {
  // R-351 (B-92's class): a touch or pen press outside, still down: only its pointer's lift or cancel ends it; WebKit sends a mouse's after a tap
  const lifting = ownPointer();
  return {
    down(e: OutsidePress<E>) {
      lifting.forget();
      if (!pressedOutside(e.target, inside)) return;
      if (byMouse(e)) ended();
      else lifting.hold(e);
    },
    up(e: Pick<OutsidePress<E>, 'pointerId'>) {
      if (!lifting.owns(e)) return;
      lifting.forget();
      ended();
    },
    cancel(e: Pick<OutsidePress<E>, 'pointerId'>) {
      if (lifting.owns(e)) lifting.forget();
    },
    /** No press outside is held any more (the edit started or ended). */
    reset() {
      lifting.forget();
    },
  };
}

/** While `active` holds, a press anywhere but `inside` runs `ended`, before the press's own handlers (a click on another row then saves the edit before selecting that row). */
export function usePressOutside(active: () => boolean, inside: (el: Element) => boolean, ended: () => void): void {
  const presses = outsidePresses(inside, ended);
  const down = (e: PointerEvent) =>
    presses.down({ pointerId: e.pointerId, pointerType: e.pointerType, target: e.target as Element | null }); // a pointer event's target is an element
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
  watch(
    active,
    (on) => {
      presses.reset();
      listen(on);
    },
    { immediate: true },
  );
  onBeforeUnmount(() => listen(false));
}

/**
 * [CMD-27] [UI-25] B-118: a press outside the new task's entry ends it. In the list it goes on to what it landed on
 * ([CMD-44]: a click on another row saves, then selects that row); the phone's sheet covers the list, so there a tap
 * only closes it, as outside a menu ([UI-50], B-107): the sheet is a layer itself, its completion list teleported.
 */
export function useEntryPressOutside(open: () => boolean, phone: () => boolean, ended: () => void): void {
  usePressOutside(
    () => open() && !phone(),
    (el) => el.closest('.entry') !== null,
    ended,
  );
  useDismissOnPressOutside(() => open() && phone(), ended, inCompletionList);
}
