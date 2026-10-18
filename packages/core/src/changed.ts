// ADR 138 decision 2, lesson 4: an editor saves only what the person changed since it opened. `Changed<T>` is a
// patch only a diff makes: `changedFields` (the view editor) and `rowEditOf` (the row editor) make one with
// `asChanged`, and only they may (signature `changed-brand`); the saves of those two editors take nothing else.

/**
 * The brand. A private name makes it nominal (a plain object never has it), and a spread drops it, so a
 * changed patch with more fields spread over or under it is a plain patch again.
 */
declare class ChangedBrand {
  // eslint-disable-next-line no-unused-private-class-members -- a brand only types read, never code
  #changed: true;
}

/**
 * A patch a diff made: what an editor's draft changed since it opened, and nothing else. Read-only, so a field
 * can't be set on it afterwards. Blind spot: `Object.assign(patch, draft)`, which TypeScript lets write a
 * read-only object.
 */
export type Changed<T> = Readonly<T> & ChangedBrand;

/** Marks a diff's result as one. Only the diffs call it (`changed-brand`); tests may, to build a save's input. */
export const asChanged = <T>(patch: T): Changed<T> => patch as Changed<T>;
