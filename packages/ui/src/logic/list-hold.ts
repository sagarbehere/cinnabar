// [CMD-33] [UI-17] ADR 241: while a mouse or trackpad pointer is over the list, rows due to leave keep their place, so
// nothing moves under a pointer about to click. Events alone decide it (no timer): the pointer over the list holds;
// leaving it, or the person scrolling it (the wheel, a trackpad's swipe), lets go. A finger never holds: it has no
// "over", and nothing but a timer would say it is done. The app lets go too when a key is taken (the keyboard in use,
// `App.vue`) and when the page is hidden (`createPageLife`).
import { onBeforeUnmount, onMounted, type Ref } from 'vue';
import { byMouse } from './press-kind';

/** What happened on the list, as the hold reads it. */
export type HoldEvent = { kind: 'enter' | 'move' | 'leave'; pointerType: string } | { kind: 'wheel' };

/**
 * ADR 241 decisions 2 and 3: whether the list is held after `e`, or null when `e` changes nothing. Where the main pointer
 * is a finger (`finger`: the phone, an iPad, [UI-96]) nothing holds, whatever an event calls itself (iOS's WebKit sends a
 * mouse's move at a tapped point while a finger is down); elsewhere a mouse over the list holds and leaving it lets go,
 * another pointer changes nothing, and the person's scroll lets go. A scroll the app makes (bringing a row into view)
 * is no wheel, so it keeps the hold.
 */
export function holdAfter(e: HoldEvent, finger: boolean): boolean | null {
  if (finger || e.kind === 'wheel') return false;
  if (!byMouse(e)) return null; // a pen or a finger on a computer's screen
  return e.kind !== 'leave';
}

/**
 * The list's hold, from the scroller's events, for a list whose props say whether the main pointer is a finger: its
 * `hold` event says what each event says (the same value again often: the app keeps one, so a move after the app let
 * go, a key's, holds again).
 */
export function useListHold(
  scroller: Readonly<Ref<HTMLElement | undefined>>,
  props: { readonly finger?: boolean | undefined },
  emit: (event: 'hold', held: boolean) => void,
): void {
  const held = (on: boolean) => emit('hold', on);
  const apply = (e: HoldEvent) => {
    const next = holdAfter(e, !!props.finger);
    if (next !== null) held(next);
  };
  const pointer = (kind: 'enter' | 'move' | 'leave') => (e: PointerEvent) =>
    apply({ kind, pointerType: e.pointerType });
  const on: [string, EventListener][] = [
    ['pointerenter', pointer('enter') as EventListener],
    ['pointermove', pointer('move') as EventListener],
    ['pointerleave', pointer('leave') as EventListener],
    ['wheel', () => apply({ kind: 'wheel' })],
  ];
  onMounted(() => {
    for (const [kind, f] of on) scroller.value?.addEventListener(kind, f, { passive: true });
  });
  onBeforeUnmount(() => {
    for (const [kind, f] of on) scroller.value?.removeEventListener(kind, f);
    held(false); // the list gone: nothing to hold
  });
}
