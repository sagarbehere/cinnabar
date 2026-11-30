// [CMD-33] [UI-17] ADR 241: while a mouse or pen is over the list, rows due to leave keep their place, so nothing
// moves under a pointer about to click. Events alone decide it (no timer): the pointer over the list holds; leaving it
// or a scroll lets go. A finger never holds: it has no "over", and nothing but a timer would say it is done. The app
// lets go too when a key is taken (the keyboard in use, `App.vue`) and when the page is hidden (`createPageLife`).
import { onBeforeUnmount, onMounted, type Ref } from 'vue';

/** What happened on the list, as the hold reads it. */
export type HoldEvent = { kind: 'enter' | 'move' | 'leave'; pointer: string } | { kind: 'scroll' };

/**
 * ADR 241 decision 2: whether the list is held after `e`, or null when `e` changes nothing. A mouse or pen holds while
 * over the list and lets go on leaving it; a finger changes nothing; a scroll lets go.
 */
export function holdAfter(e: HoldEvent): boolean | null {
  if (e.kind === 'scroll') return false;
  if (e.pointer !== 'mouse' && e.pointer !== 'pen') return null; // a finger never holds
  return e.kind !== 'leave';
}

/**
 * The list's hold, from the scroller's events: `held` hears what each event says (the same value again often: the app
 * keeps one, so a move after the app let go, a key's, holds again).
 */
export function useListHold(scroller: Readonly<Ref<HTMLElement | undefined>>, held: (on: boolean) => void): void {
  const apply = (e: HoldEvent) => {
    const next = holdAfter(e);
    if (next !== null) held(next);
  };
  const pointer = (kind: 'enter' | 'move' | 'leave') => (e: PointerEvent) => apply({ kind, pointer: e.pointerType });
  const on: [string, EventListener][] = [
    ['pointerenter', pointer('enter') as EventListener],
    ['pointermove', pointer('move') as EventListener],
    ['pointerleave', pointer('leave') as EventListener],
    ['scroll', () => apply({ kind: 'scroll' })],
  ];
  onMounted(() => {
    for (const [kind, f] of on) scroller.value?.addEventListener(kind, f, { passive: true });
  });
  onBeforeUnmount(() => {
    for (const [kind, f] of on) scroller.value?.removeEventListener(kind, f);
    held(false); // the list gone: nothing to hold
  });
}
