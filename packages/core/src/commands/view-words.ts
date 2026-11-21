// What the view editor and a view that needs repair say that a spec ID words (R-13), here so the phone says the same.

/** [PROP-12] [PROP-18] A view that needs repair, with its first problem: its sidebar tooltip, its header and its Settings row (ADR 098). */
export const needsRepairText = (problem: string): string => `Needs repair: ${problem}`;

/**
 * [UI-67] The editor's question when a sidebar view is clicked with changes unsaved (`view`: its name, or null
 * for a new view): its title, the question, the answer that discards, and the one that keeps editing (the cancel).
 */
export const discardChangesQuestion = (
  view: string | null,
): { title: string; message: string; discard: string; stay: string } => ({
  title: 'Unsaved changes',
  message: view === null ? 'Discard this new view?' : `Discard your changes to “${view}”?`,
  discard: 'Discard',
  stay: 'Keep editing',
});
