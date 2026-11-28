// [UI-87] The rule for a stack of screens on the phone (Settings', Help's): the screen coming up takes the focus, so
// the keys and a screen reader go on from it. Written once, for both stacks.
import { nextTick, watch } from 'vue';
import { isTextField } from './keymap';

export interface StackFocus<S extends string> {
  /** The screen on top, or none (the desktop, which has no stack). */
  screen: () => S | null | undefined;
  /** How many screens are under one (the stack's own count). */
  under: (s: S) => number;
  /** A deeper screen came up: focus its "‹", before its contents. */
  deeper: () => void;
  /** Back to a screen under: focus what it showed (`now`, the screen now on top). */
  back: (now: S) => void;
  /** The element with the focus once the screen is drawn (the page's by default). */
  focused?: () => Element | null;
}

/**
 * When the top screen changes, after it is drawn: a deeper one focuses its "‹"; going back, what the screen showed. A
 * text field that has the focus by then keeps it: a field the screen came up for (*Rename this device…*) asked for it.
 */
export function useStackFocus<S extends string>(f: StackFocus<S>): void {
  watch(f.screen, async (now, was) => {
    if (!now || !was || now === was) return;
    await nextTick();
    if (isTextField((f.focused ?? (() => document.activeElement))())) return;
    if (f.under(now) > f.under(was)) f.deeper();
    else f.back(now);
  });
}
