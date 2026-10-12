// What the view editor says that a spec ID words (R-13), here so the phone says the same.

/** [UI-67] The editor's question when a sidebar view is clicked with changes unsaved: the view's name, or null for a new view. */
export const discardChangesQuestion = (view: string | null): string =>
  view === null ? 'Discard this new view?' : `Discard your changes to “${view}”?`;
