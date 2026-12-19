// [DATA-69] ADR 260: how a task's kind is stored and read. Only a reminder's is stored (decision 14): a task's kind is
// absent, never written as `task`, so an older replica meets the column only once a reminder exists. Anything stored but
// `reminder` (none, or another version's or a damaged value) reads as a task everywhere, and no repair writes over it
// (ADR 251, as a status). Every reader goes through here: SQL by `kindIs` and `readKind`, code by `kindOf`.
import { TASK_KINDS, type Status, type TaskKind } from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';

const col = (alias?: string) => (alias ? `${alias}.kind` : 'kind');

/** SQL: whether a `task` row's kind reads as `kind`. */
const kindIs = (kind: TaskKind, alias?: string): string =>
  kind === 'reminder' ? `${col(alias)} IS 'reminder'` : `${col(alias)} IS NOT 'reminder'`;

/** SQL: the kind as read, for a projection (`tasks_v`). */
export const readKind = (alias?: string): string =>
  `CASE WHEN ${kindIs('reminder', alias)} THEN 'reminder' ELSE 'task' END`;

/** A raw row's kind, as read. */
export const kindOf = (stored: unknown): TaskKind => (stored === 'reminder' ? 'reminder' : 'task');

/** [UI-122] ADR 260 decision 10: whether a task as read is a dismissed reminder (a done one), as its row and pane show it. */
export const isDismissed = (task: { kind: TaskKind; status: Status }): boolean =>
  task.kind === 'reminder' && task.status === 'done';

/** ADR 250 decision 11: whether a stored kind is one this version knows; absent (NULL) reads as a task, as always. */
export const knownKind = (stored: unknown): boolean =>
  stored === null || (TASK_KINDS as readonly unknown[]).includes(stored);

/** [DATA-69] What a kind written or imported needs: none (a task's), `task` or `reminder`; null when it is one. */
export const kindProblem = (v: string | null): string | null =>
  knownKind(v) ? null : 'A task’s kind is task or reminder.';

/** [DATA-69] Decision 14: the column's value a write sets for a kind: `reminder`, or none for a task (never `task`). */
export const kindColumn = (kind: string | null): string | null => (kind === 'task' ? null : kind);

/**
 * [DATA-69] Decision 14: a whole row as a copy or an import writes it: a `task` kind as none, and none left out where the
 * row (`stored`: as it is, absent for a new one) holds none, so nothing writes the column for a task. A reminder's kind
 * stays; none is written over a stored kind only when the row names the column: a row without it (an older version's
 * export) says nothing of the kind, and an import writes the columns its file's row holds (`upsertKnown`).
 */
export function withKindAsStored<R extends Row>(values: R, stored?: Row): R {
  const kind = kindColumn(typeof values.kind === 'string' ? values.kind : null);
  if (kind !== null) return { ...values, kind };
  if ('kind' in values && stored?.kind !== null && stored?.kind !== undefined) return { ...values, kind: null };
  const { kind: _absent, ...rest } = values;
  return rest as R;
}
