// How a view is grouped ([VIEW-18], ADR 074): by nothing, by top-level task, or by a built-in date.
import { builtinName, DATE_FIELDS, isDateField, type DateField } from '@cinnabar/filter';

/** A grouping a view may have. */
export type GroupBy = { by: 'root' } | { by: 'field'; field: DateField } | null;
/** What a stored view holds: whatever sync or an import wrote. Read it through `groupingOf`. */
export type StoredGroupBy = { by: 'root' } | { by: 'field'; field: string } | null;

interface Grouped {
  group_by: StoredGroupBy;
}

const dates = DATE_FIELDS.map((f) => builtinName(f).toLowerCase());
const GROUPING_PROBLEM = `Views can be grouped by top-level task, ${dates.slice(0, -1).join(', ')} or ${dates.at(-1)}.`;

/** A view's grouping, or none when it isn't one a view may have. */
export function groupingOf(view: Grouped): GroupBy {
  const g = view.group_by;
  if (g?.by === 'root') return { by: 'root' };
  if (g?.by === 'field' && isDateField(g.field)) return { by: 'field', field: g.field };
  return null;
}

/** The date a view is grouped by, if any. */
export function groupFieldOf(view: Grouped): DateField | undefined {
  const g = groupingOf(view);
  return g?.by === 'field' ? g.field : undefined;
}

/** [VIEW-18] Why a view's grouping isn't allowed: nothing, or the one reason. */
export const groupingProblems = (view: Grouped): string[] => (view.group_by !== null && groupingOf(view) === null ? [GROUPING_PROBLEM] : []);
