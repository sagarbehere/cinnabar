// [CMD-55] ADR 212's amendment (b): moving the selection by groups over the rows as drawn (`buildRows`): the task beside a
// group a fold hides, and the first task of the next or previous group.
import { headingAbove, type ListRow } from './rows';
type TaskRow = Extract<ListRow, { kind: 'task' }>;

/** [CMD-55] The task drawn first below group `g`'s rows, else the last task drawn above its heading. */
export function besideGroup(rows: readonly ListRow[], g: string): TaskRow | undefined {
  const at = rows.findIndex((r) => r.kind === 'group' && r.group === g);
  if (at === -1) return undefined;
  let end = at + 1;
  while (end < rows.length && rows[end]?.kind !== 'group') end++;
  const below = rows.slice(end).find((r): r is TaskRow => r.kind === 'task');
  return (
    below ??
    rows
      .slice(0, at)
      .reverse()
      .find((r): r is TaskRow => r.kind === 'task')
  );
}

/**
 * [CMD-55] The first task of the next (1) or previous (-1) group drawn after or before the active row's group (from the
 * list's start or end with none), passing groups with no task drawn (folded, or empty).
 */
export function firstOfGroup(rows: readonly ListRow[], active: string | null, direction: 1 | -1): TaskRow | undefined {
  const heads = rows.flatMap((r, i) => (r.kind === 'group' ? [i] : []));
  const at = active === null ? -1 : rows.findIndex((r) => r.kind === 'task' && r.key === active);
  const own = at === -1 ? -1 : (headingAbove(rows, at)?.index ?? -1); // the active row's group's heading
  const order =
    direction === 1
      ? heads.filter((h) => (at === -1 ? true : h > at))
      : heads.filter((h) => h < (own === -1 ? (at === -1 ? rows.length : at) : own)).reverse();
  for (const h of order) {
    const first = rows[h + 1];
    if (first?.kind === 'task') return first;
  }
  return undefined;
}

/**
 * [CMD-55] ADR 212 point 12 (B-175): the group *Unfold group* unfolds: the nearest folded group drawn above the active row
 * (a fold moves the selection into the next group, so fold then unfold puts the list back); none with none folded above.
 */
export function foldedGroupAbove(rows: readonly ListRow[], active: string | null): string | undefined {
  const at = active === null ? -1 : rows.findIndex((r) => r.kind === 'task' && r.key === active);
  for (let i = at - 1; i >= 0; i--) {
    const r = rows[i];
    if (r?.kind === 'group' && r.folded) return r.group;
  }
  return undefined;
}
