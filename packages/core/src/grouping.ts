// How a view is grouped ([VIEW-18], ADR 074): by nothing, by top-level task, or by a built-in date.
import { builtinName, DATE_FIELDS, isDateField, isRecord, type DateField } from '@cinnabar/filter';
import { listText } from './plural';

/** A grouping a view may have. */
export type GroupBy = { by: 'root' } | { by: 'field'; field: DateField } | null;
/** What a stored view holds: whatever sync or an import wrote (R-186). Read it through `groupingOf`, or `storedGroupField`. */
export type StoredGroupBy = unknown;

interface Grouped {
  group_by: StoredGroupBy;
}

/** [VIEW-18] A grouping's name: the view editor's picker shows it, the filter pill and the refusal say "by" it (R-159: one name). */
export const groupLabel = (g: NonNullable<GroupBy>): string => (g.by === 'root' ? 'Top-level task' : builtinName(g.field));

const named = [{ by: 'root' } as const, ...DATE_FIELDS.map((field) => ({ by: 'field', field }) as const)].map((g) => groupLabel(g).toLowerCase());
const GROUPING_PROBLEM = `Views can be grouped by ${listText(named, 'or')}.`;

/** A view's grouping, or none when it isn't one a view may have. */
export function groupingOf(view: Grouped): GroupBy {
  const g = view.group_by;
  if (isRecord(g) && g.by === 'root') return { by: 'root' };
  const field = storedGroupField(g);
  return field !== undefined && isDateField(field) ? { by: 'field', field } : null;
}

/** The field a stored grouping names, any text, whether or not a view may be grouped by it: what renaming a key and a view's fields read. */
export function storedGroupField(stored: StoredGroupBy): string | undefined {
  return isRecord(stored) && stored.by === 'field' && typeof stored.field === 'string' ? stored.field : undefined;
}

/** The date a view is grouped by, if any. */
export function groupFieldOf(view: Grouped): DateField | undefined {
  const g = groupingOf(view);
  return g?.by === 'field' ? g.field : undefined;
}

/** [VIEW-18] Why a view's grouping isn't allowed: nothing, or the one reason. */
export const groupingProblems = (view: Grouped): string[] => (view.group_by !== null && groupingOf(view) === null ? [GROUPING_PROBLEM] : []);
