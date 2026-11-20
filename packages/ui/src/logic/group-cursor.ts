// [CMD-55] ADR 212's amendment (b): moving the selection by groups over the rows as drawn (`buildRows`): the task beside a
// group a fold hides, and the first task of the next or previous group.
import type { ListRow } from './rows';
type TaskRow = Extract<ListRow, { kind: 'task' }>;
/** A group's heading (a date's or a choice property's), not a task's nor the "At a time" section's. */
const groupHeading = (r: ListRow | undefined): r is Extract<ListRow, { kind: 'heading' }> & { group: string } => r?.kind === 'heading' && r.taskId === undefined && r.group !== undefined;

/** [CMD-55] The task drawn first below group `g`'s rows, else the last task drawn above its heading. */
export function besideGroup(rows: readonly ListRow[], g: string): TaskRow | undefined {
  const at = rows.findIndex((r) => groupHeading(r) && r.group === g);
  if (at === -1) return undefined;
  let end = at + 1;
  while (end < rows.length && !groupHeading(rows[end])) end++;
  const below = rows.slice(end).find((r): r is TaskRow => r.kind === 'task');
  return below ?? rows.slice(0, at).reverse().find((r): r is TaskRow => r.kind === 'task');
}

/**
 * [CMD-55] The first task of the next (1) or previous (-1) group drawn after or before the active row's group (from the
 * list's start or end with none), passing groups with no task drawn (folded, or empty).
 */
export function firstOfGroup(rows: readonly ListRow[], active: string | null, direction: 1 | -1): TaskRow | undefined {
  const heads = rows.flatMap((r, i) => (groupHeading(r) ? [i] : []));
  const at = active === null ? -1 : rows.findIndex((r) => r.kind === 'task' && r.key === active);
  const own = at === -1 ? -1 : heads.filter((h) => h < at).at(-1) ?? -1; // the active row's group's heading
  const order = direction === 1 ? heads.filter((h) => (at === -1 ? true : h > at)) : heads.filter((h) => h < (own === -1 ? (at === -1 ? rows.length : at) : own)).reverse();
  for (const h of order) {
    const first = rows[h + 1];
    if (first?.kind === 'task') return first;
  }
  return undefined;
}

