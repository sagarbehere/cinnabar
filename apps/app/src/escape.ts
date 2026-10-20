// [CMD-28] What Esc closes: the innermost thing open when its turn comes, which may be one a key queued
// before it opened after it was pressed (ADR 055: keys resolve at their turn); else the selection ([CMD-24]).
// And what any key queued that way does: one typed for a field that opened before its turn is no shortcut.
import { ESCAPE } from '@cinnabar/core';
import { innermost, OVERLAYS, type OverlayState } from './state/overlays';

/** The part of the store's state Esc reads and clears. */
export interface EscState extends OverlayState {
  selection: readonly string[];
  /** Where a ⇧↑ ⇧↓ extension starts ([UI-74]). */
  anchor: string | null;
}

/** Closes the innermost thing open (`OVERLAYS`' order), else the selection. */
export function closeInnermost(s: EscState, closeScreen: () => void): void {
  const open = innermost(s);
  if (open) open.close(s, closeScreen);
  else Object.assign(s, { selection: [], anchor: null }); // [UI-74] a later ⇧↑ ⇧↓ starts afresh
}

/** What a queued key reads at its turn: the state Esc reads, and whether the quick filter is open. */
export interface KeyTurnState extends EscState {
  quick: unknown;
}

/**
 * [CMD-28] Whether a key runs as a shortcut at its turn. Not when an overlay that takes typed keys is open (a
 * question, a picker, the row editor, the entry row): it was typed for that (an Esc closes the innermost thing instead). Nor when the
 * quick filter was opened or refocused after it was pressed (`quickAtPress` and `quickNow`: the count of
 * those requests then and now, which never restarts): it was typed for the filter's field before that
 * had the focus. The filter stays open while the list is used, so a key pressed after its field took the
 * focus and left it runs as usual.
 */
export function runsAtItsTurn(s: KeyTurnState, closeScreen: () => void, key: { keys: string; quickAtPress: number; quickNow: number }): boolean {
  if (OVERLAYS.some((o) => o.takesTyped && o.isOpen(s))) {
    if (key.keys === ESCAPE) closeInnermost(s, closeScreen);
    return false;
  }
  return !(s.quick && key.quickNow !== key.quickAtPress && key.keys !== ESCAPE);
}

/**
 * [CMD-28] A screen's own Esc or Close (the editor's Cancel, Settings', Help's), at its turn: it closes the screen,
 * unless a question or a picker opened over it since it was pressed, which it closes instead (R-146 review F1).
 */
export function closeScreenAtItsTurn(s: EscState, closeScreen: () => void): void {
  if (OVERLAYS.some((o) => o.takesTyped && o.isOpen(s))) closeInnermost(s, closeScreen);
  else closeScreen();
}
