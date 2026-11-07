/**
 * [UI-55] B-89's class (R-346): a row a pointer chose is under the pointer, so its becoming the chosen one scrolls
 * nothing; one the keys or the store chose (a key in the store, Quick find, a task made) is brought into view. For a
 * list whose choice also moves from outside it: `mark(key)` as the pointer chooses a row, `takes(key)` in the watch on
 * the choice, true when that change was the pointer's (and forgotten either way, so the next change is judged afresh).
 * A list whose every change of the choice is its own (the completion lists of EntryField and ValueBox) reveals on its key path instead.
 */
export function chosenByPointer(): { mark: (key: string) => void; takes: (key: string | null | undefined) => boolean } {
  let marked: string | null = null;
  return {
    mark: (key) => void (marked = key),
    takes: (key) => {
      const byPointer = key !== null && key !== undefined && key === marked;
      marked = null;
      return byPointer;
    },
  };
}
