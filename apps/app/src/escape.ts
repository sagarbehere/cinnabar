// [CMD-28] What Esc closes: the innermost thing open when its turn comes, which may be one a key queued
// before it opened after it was pressed (ADR 055: keys resolve at their turn); else the selection ([CMD-24]).
// And what any key queued that way does: one typed for a field that opened before its turn is no shortcut.
import { ESCAPE } from '@cinnabar/core';

/** The part of the store's state Esc reads and clears. */
export interface EscState {
  screen: string;
  ask: unknown;
  picker: unknown;
  editingId: string | null;
  entry: unknown;
  detailOpen: boolean;
  helpPane: unknown;
  selection: readonly string[];
  /** Where a ⇧↑ ⇧↓ extension starts ([UI-74]). */
  anchor: string | null;
}

/** Closes the innermost thing: a screen (`closeScreen`), the question, a picker, the row editor, the entry row, the pane, Help's pane. */
export function closeInnermost(s: EscState, closeScreen: () => void): void {
  if (s.screen !== 'list') closeScreen(); // [CMD-32] the Trash; Help, Settings or the editor a queued key opened
  else if (s.ask) s.ask = null; // [TREE-11] the question's Cancel
  else if (s.picker) s.picker = null;
  else if (s.editingId) s.editingId = null;
  else if (s.entry) s.entry = null;
  else if (s.detailOpen) s.detailOpen = false;
  else if (s.helpPane) s.helpPane = null;
  else Object.assign(s, { selection: [], anchor: null }); // [UI-74] a later ⇧↑ ⇧↓ starts afresh
}

/** What a queued key reads at its turn: the state Esc reads, and whether the quick filter is open. */
export interface KeyTurnState extends EscState {
  quick: unknown;
}

/**
 * [CMD-28] Whether a key runs as a shortcut at its turn. Not when a picker, the row editor, the entry row
 * or a question is open: it was typed for that (an Esc closes the innermost thing instead). Nor when the
 * quick filter was opened or refocused after it was pressed (`quickAtPress` and `quickNow`: the count of
 * those requests then and now, which never restarts): it was typed for the filter's field before that
 * had the focus. The filter stays open while the list is used, so a key pressed after its field took the
 * focus and left it runs as usual.
 */
export function runsAtItsTurn(s: KeyTurnState, closeScreen: () => void, key: { keys: string; quickAtPress: number; quickNow: number }): boolean {
  if (s.picker || s.editingId || s.entry || s.ask) {
    if (key.keys === ESCAPE) closeInnermost(s, closeScreen);
    return false;
  }
  return !(s.quick && key.quickNow !== key.quickAtPress && key.keys !== ESCAPE);
}
