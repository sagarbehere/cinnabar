// [CMD-27] [CMD-44] "Clicking elsewhere" ends an edit in the list: the entry row, the row editor. It is heard as a press,
// not a blur: iOS moves no focus at a tap on empty space, so a field there is never blurred.
import { onBeforeUnmount, watch } from 'vue';

/** Whether a press on `target` is outside: neither in the edit (`inside`) nor on its completion list, which is teleported to the body. */
export function pressedOutside<E extends { closest: (selector: string) => unknown }>(target: E | null, inside: (el: E) => boolean): boolean {
  return target !== null && !inside(target) && target.closest('.qe-list') === null;
}

/**
 * While `active` holds, a press anywhere but `inside` runs `ended`, before the press's own handlers (a press on
 * another row then saves the edit before selecting that row, as a blur did on the desktop).
 */
export function usePressOutside(active: () => boolean, inside: (el: Element) => boolean, ended: () => void): void {
  const onPress = (e: PointerEvent) => {
    if (pressedOutside(e.target as Element | null, inside)) ended(); // a pointer event's target is an element
  };
  const stop = () => document.removeEventListener('pointerdown', onPress, true);
  watch(active, (on) => (on ? document.addEventListener('pointerdown', onPress, true) : stop()), { immediate: true });
  onBeforeUnmount(stop);
}
