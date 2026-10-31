// [UI-90] ADR 175 decision 2: the text typed in a field that saves only at its end (a new task's title, in the entry
// row or the phone's sheet; an open row edit), shared while the field is open, so the app can keep it when hidden.
// A field that holds such text shares it here: the reviewer's item (`docs/reviews/commit-review.md`).

/** Which field: the entry's (the row or the sheet, one at a time) or the row editor's. */
export type TypedField = 'entry' | 'rename';

const fields = new Map<TypedField, () => string>();

/** Shares what is typed in `field` while it is open; returns how to stop (the field closed or went). */
export function shareTyped(field: TypedField, text: () => string): () => void {
  fields.set(field, text);
  return () => {
    if (fields.get(field) === text) fields.delete(field);
  };
}

/** What is typed in `field` now: empty when it isn't open. */
export const typedIn = (field: TypedField): string => fields.get(field)?.() ?? '';
