// D96, review F5 of da621b1: what a press is made with, asked one way: a mouse's (a trackpad's too, which browsers report
// as a mouse) drags at once and right-clicks; a finger's or a pen's long-presses and scrolls the list, and drags only once
// a hold has lifted its row, on the phone and wherever the main pointer is a finger (ADR 191). The key glyphs ask another
// question (`key-hints.ts`: a finger or a pen hides them, a press of unknown kind keeps them).

/** The press is a mouse's (or a trackpad's), not a finger's or a pen's. */
export const byMouse = (e: { pointerType: string }): boolean => e.pointerType === 'mouse';

/** A pointer event, or what a tracker reads of one. */
type Pointered = Event | { pointerId: number };
/** The pointer an event came from: the one place it is read (signature `hand-written-pointer-filter`). */
const idOf = (e: Pointered): number | undefined => (e as { pointerId?: number }).pointerId;

/**
 * R-351, R-357 (B-92's class): the one pointer a press, a hold or a drag follows. WebKit sends a mouse's move, lift and
 * cancel at a tapped point while a finger is held: taken as the finger's, they cancelled a long-press, swiped a row, or
 * could move and drop a finger's drag. Every tracker that hears the window's pointer events asks `owns` before acting.
 */
export function ownPointer() {
  let id: number | null = null;
  return {
    /** Follows the pointer of `e` from now on. */
    hold: (e: Pointered) => void (id = idOf(e) ?? null),
    /** Whether `e` is the followed pointer's (none is followed: no). */
    owns: (e: Pointered) => id !== null && idOf(e) === id,
    /** Whether a pointer is followed. */
    holding: () => id !== null,
    forget: () => void (id = null),
  };
}
