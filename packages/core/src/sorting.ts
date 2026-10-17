// How a view is sorted ([VIEW-11], ADR 124 decision 3, R-72): by hand, or by fields. The one reader of a
// stored sort, as `grouping.ts` is of a grouping: a sort this version can't read reads as manual and needs repair.

/** One field of a sort. */
export interface SortField {
  field: string;
  dir: 'asc' | 'desc';
}

/** [VIEW-11] A sort a view may have; `subtasks: false` ("Sort subtasks too" off): the fields order only top-level tasks. */
export type ViewSort = { kind: 'manual' } | { kind: 'fields'; fields: SortField[]; subtasks?: boolean };
/** What a stored view holds: whatever sync or an import wrote. Read it through `sortingOf`. */
export type StoredSort = unknown;

interface Sorted {
  sort: StoredSort;
}

const MANUAL: ViewSort = { kind: 'manual' };
const SORT_PROBLEM = 'Views are sorted by hand or by fields.';

const isSortField = (f: unknown): f is SortField =>
  typeof f === 'object' && f !== null && typeof (f as SortField).field === 'string' && ((f as SortField).dir === 'asc' || (f as SortField).dir === 'desc');

/** The stored sort as one a view may have, or null when this version can't read it. */
function readSort(stored: StoredSort): ViewSort | null {
  if (typeof stored !== 'object' || stored === null) return null;
  const s = stored as Record<string, unknown>;
  if (s.kind === 'manual') return MANUAL;
  if (s.kind !== 'fields' || !Array.isArray(s.fields) || !s.fields.every(isSortField) || (s.subtasks !== undefined && typeof s.subtasks !== 'boolean')) return null;
  return { kind: 'fields', fields: s.fields.map((f) => ({ field: f.field, dir: f.dir })), ...(s.subtasks === false ? { subtasks: false } : {}) };
}

/** [VIEW-11] A view's sort; manual when this version can't read it (Q45). */
export const sortingOf = (view: Sorted): ViewSort => readSort(view.sort) ?? MANUAL;

/** [VIEW-11] [TREE-06] Whether the view is ordered by hand: the move keys, drops and the entry row ask this. */
export const isManualSort = (view: Sorted): boolean => sortingOf(view).kind === 'manual';

/** [VIEW-11] "Sort subtasks too": whether the fields order subtasks as well (on unless turned off; a manual sort orders nothing). */
export const sortsSubtasks = (sort: ViewSort): boolean => sort.kind !== 'fields' || sort.subtasks !== false;

/** [VIEW-11] Why a view's sort can't be read: nothing, or the one reason ([PROP-12], as `groupingProblems`). */
export const sortProblems = (view: Sorted): string[] => (readSort(view.sort) === null ? [SORT_PROBLEM] : []);
