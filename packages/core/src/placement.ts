// Where a new task's entry row goes on a level ([CMD-29], [VIEW-11]).
import { STAMPED_FIELDS } from '@cinnabar/filter';
import { sortingOf, sortsSubtasks } from './sorting';
import type { View } from './views';

/** A place on a level: its top, its end, or after a task. */
export type EntryPlace = 'first' | 'last' | { after: string };
type Sorted = Pick<View, 'sort' | 'hierarchy_mode'>;

/** [VIEW-11] Whether the view's sort orders this level (the top level, or subtasks too). */
export function levelSorted(view: Sorted, parent: string | null): boolean {
  const sort = sortingOf(view);
  if (sort.kind !== 'fields') return false;
  return parent === null || view.hierarchy_mode === 'flat' || sortsSubtasks(sort);
}

/**
 * [CMD-29] Where the entry row goes on a level: where the view's sort will put a new task if it
 * sorts that level (the top for "created/updated, newest first", else the end), otherwise `manual`.
 */
export function entryPlacement(view: Sorted, parent: string | null, manual: EntryPlace): EntryPlace {
  const sort = sortingOf(view);
  if (sort.kind !== 'fields' || !levelSorted(view, parent)) return manual;
  const first = sort.fields[0];
  return first && STAMPED_FIELDS.includes(first.field) && first.dir === 'desc' ? 'first' : 'last';
}
