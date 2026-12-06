// How a view is sorted ([VIEW-11], ADR 124 decision 3, R-72): by hand, or by fields. The one reader of a
// stored sort, as `grouping.ts` is of a grouping: a sort this version can't read reads as manual and needs repair.
import { isRecord } from '@cinnabar/filter';

/** One field of a sort. */
export interface SortField {
  field: string;
  dir: 'asc' | 'desc';
}

/**
 * [VIEW-11] A sort a view may have; `subtasks: false` ("Sort subtasks too" off): the fields order only top-level tasks.
 * [VIEW-20] By hand, `times`: the tasks at a set time today first, in that direction (ADR 203); absent, off.
 */
export type ViewSort =
  { kind: 'manual'; times?: SortField['dir'] } | { kind: 'fields'; fields: SortField[]; subtasks?: boolean };
/** What a stored view holds: whatever sync or an import wrote. Read it through `sortingOf`. */
export type StoredSort = unknown;

export interface Sorted {
  sort: StoredSort;
}

const MANUAL: ViewSort = { kind: 'manual' };
const SORT_PROBLEM = 'Views are sorted by hand or by fields.';

const isSortField = (f: unknown): f is SortField =>
  isRecord(f) && typeof f.field === 'string' && (f.dir === 'asc' || f.dir === 'desc');

/** The stored sort as one a view may have, or null when this version can't read it. */
function readSort(stored: StoredSort): ViewSort | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const s = stored as Record<string, unknown>;
  if (s.kind === 'manual') {
    if (s.times === undefined) return MANUAL;
    return s.times === 'asc' || s.times === 'desc' ? { kind: 'manual', times: s.times } : null; // [VIEW-20]
  }
  if (
    s.kind !== 'fields' ||
    !Array.isArray(s.fields) ||
    !s.fields.every(isSortField) ||
    (s.subtasks !== undefined && typeof s.subtasks !== 'boolean')
  )
    return null;
  return {
    kind: 'fields',
    fields: s.fields.map((f) => ({ field: f.field, dir: f.dir })),
    ...(s.subtasks === false ? { subtasks: false } : {}),
  };
}

/**
 * ADR 250 decision 11: whether a stored sort is wholly of a form this version reads: `readSort`'s, with no key beyond
 * its forms' at any level (a rewrite of the sort would lose one).
 */
export function knownSort(stored: StoredSort): boolean {
  if (readSort(stored) === null) return false;
  const s = stored as Record<string, unknown>;
  const within = (o: object, keys: readonly string[]) => Object.keys(o).every((k) => keys.includes(k));
  if (s.kind === 'manual') return within(s, ['kind', 'times']);
  return within(s, ['kind', 'fields', 'subtasks']) && (s.fields as object[]).every((f) => within(f, ['field', 'dir']));
}

/** [VIEW-11] A view's sort; manual when this version can't read it (Q45). */
export const sortingOf = (view: Sorted): ViewSort => readSort(view.sort) ?? MANUAL;

/**
 * [VIEW-11] [TREE-06] [CMD-09] Whether siblings show in the order they are stored in: the view is sorted by hand, or there is no
 * view (a caller without a list, as the agent will be, works in the stored order). The move keys, drops, the drag and the
 * operations ask this one question (R-218, R-234).
 */
export const ordersByHand = (view: Sorted | undefined): boolean =>
  view === undefined || sortingOf(view).kind === 'manual';

/** [VIEW-20] ADR 203: the direction a view sorted by hand puts its tasks at a set time first in, or none (off, or another sort). */
export const timesFirst = (sort: ViewSort): SortField['dir'] | undefined =>
  sort.kind === 'manual' ? sort.times : undefined;

/** [VIEW-11] "Sort subtasks too": whether the fields order subtasks as well (on unless turned off; a manual sort orders nothing). */
export const sortsSubtasks = (sort: ViewSort): boolean => sort.kind !== 'fields' || sort.subtasks !== false;

/** [VIEW-11] Why a view's sort can't be read: nothing, or the one reason ([PROP-12], as `groupingProblems`). */
export const sortProblems = (view: Sorted): string[] => (readSort(view.sort) === null ? [SORT_PROBLEM] : []);
