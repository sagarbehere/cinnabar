// [CMD-28] What Esc closes: the innermost thing open when its turn comes, which may be one a key queued
// before it opened after it was pressed (ADR 055: keys resolve at their turn); else the selection ([CMD-24]).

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
  else s.selection = [];
}
