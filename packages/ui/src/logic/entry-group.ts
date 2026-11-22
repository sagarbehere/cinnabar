// [CMD-29] [VIEW-18] ADR 212: the entry row's group, read from the rows as drawn (`buildRows`): where a new task's row goes in
// a grouped list, the group it opens in, after a reopen, beside an "At a set time" row, and the one its task takes (R-506: ui
// logic's, beside the drop line's `groupAbove`; the app's entry state only keeps and wires it).
import type { EntryPlace } from '@cinnabar/core';
import { groupAbove, groupOfKey, type ListRow } from './rows';

/**
 * [CMD-29] [VIEW-18] The row a new top-level task's entry row follows in a grouped view, the task landing in `group`
 * (a date's day, or a choice property's option, ADR 212): the group's heading (`first`) or its last row; a group not
 * drawn yet, where it will be drawn (after the groups before it in core's `groupOrderOf`), its heading coming with the task.
 */
export function entryAnchorIn(
  rows: readonly ListRow[],
  group: string,
  place: EntryPlace,
  groupOrder: (a: string, b: string) => number,
): string | null {
  let before: string | null = null; // the last row of the groups that come before it
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i] as ListRow;
    if (row.kind === 'group') {
      const order = groupOrder(row.group, group);
      if (order > 0) return before;
      if (order === 0 && place === 'first') return row.key;
    }
    before = row.key;
  }
  return before;
}

/** [VIEW-18] ADR 212: the group an entry row opens in: a new top-level task's landing group; one below or under the selected task, that row's. */
export function entryGroupAt(
  kind: 'task' | 'below' | 'subtask',
  one: string | null,
  landing: string | undefined,
  groupOf: (id: string) => string | undefined,
): { group?: string } {
  const group = one === null || kind === 'task' ? landing : groupOf(one);
  return group === undefined ? {} : { group };
}

/** [VIEW-18] ADR 212 (review F2 of fe2f84b): a reopened entry row's group: the task it follows', else its parent's, else the landing group. */
export function reopenedGroup(
  place: EntryPlace,
  parent: string | null,
  landing: string | undefined,
  groupOf: (id: string) => string | undefined,
): { group?: string } {
  const near = typeof place === 'object' ? place.after : parent;
  return entryGroupAt(near === null ? 'task' : 'below', near, landing, groupOf);
}

/**
 * [VIEW-18] ADR 212: the group task `id` is drawn in: its selected copy's (`keyFor`), or, drawn in the "At a set time" section
 * (no group, review F1 of fe2f84b), its copy in the tree's; with none drawn there (D117), the group its value puts it in
 * (core's `taskGroup`, B-168; '' for none, as a key's).
 */
export function taskGroupIn(rows: readonly ListRow[], keyFor: (id: string) => string, id: string): string | undefined {
  const drawn =
    groupOfKey(keyFor(id)) ?? groupOfKey(rows.find((r) => r.kind === 'task' && r.id === id && !r.timed)?.key ?? id);
  if (drawn !== undefined) return drawn;
  const own = rows.find((r) => r.kind === 'task' && r.id === id && r.timed);
  const value = own?.kind === 'task' ? own.item.taskGroup : undefined;
  return value === undefined ? undefined : (value ?? '');
}

/** [VIEW-18] ADR 212: an entry row's group, kept as it moves level (Tab, ⇧Tab). */
export const inGroupOf = (e: { group?: string } | null): { group?: string } =>
  e?.group === undefined ? {} : { group: e.group };

/** [VIEW-18] ADR 212: the group the entry row is drawn in (after the row `anchorKey`), as a drop line reads its own (`groupAbove`). */
function drawnGroup(row: { anchorKey: string | null } | null, rows: readonly ListRow[]): string | undefined {
  if (!row) return undefined;
  return groupAbove(rows, row.anchorKey === null ? 0 : rows.findIndex((r) => r.key === row.anchorKey) + 1);
}

/**
 * [VIEW-18] [CMD-29] ADR 212 decision 5: the group whose option the entry row's task takes: the one it was opened in, else the
 * one it is drawn in. Enter's write and the summary line's asker both read it (review F1 of 4db2ef0).
 */
export const entryGroupOf = (
  e: { group?: string } | null,
  row: { anchorKey: string | null } | null,
  rows: readonly ListRow[],
): string | undefined => e?.group ?? (e ? drawnGroup(row, rows) : undefined);
