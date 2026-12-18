// [VIEW-17] A view that follows one task (ADR 044): which task, where it stands, and what the view
// says about it.
import { filterLeaves, isUnder, type Filter, type TaskKind } from '@cinnabar/filter';
import { doneWord } from './commands/task-words';
import type { Schema, TaskState } from './query';
import { quotedTitle } from './title-text';

/** The tasks whose branches a filter names with `under:`. */
export const branchesOf = (f: Filter): string[] => filterLeaves(f).flatMap((l) => (isUnder(l) ? [l.under] : []));

/**
 * [VIEW-17] The task a view follows: the one task its filter names with `under:` (none when it
 * names several), and where that task stands.
 */
export function viewBranch(
  schema: Schema,
  view: { filter: Filter },
): { id: string; state: TaskState; title: string; kind: TaskKind } | null {
  const ids = [...new Set(branchesOf(view.filter))];
  if (ids.length !== 1 || !schema.taskState) return null;
  const id = ids[0] as string;
  return { id, ...schema.taskState(id) };
}

/**
 * [VIEW-17] What a view says about the task it follows once that task isn't open: "“Plan trip” is
 * done", "“Plan trip” is in the Trash", "The task this view showed was deleted forever". The
 * sidebar's tooltip shows it as it is; the notice above the list, and the view's problem, are
 * `branchNoticeText`.
 */
export function branchStatusText(b: { state: Exclude<TaskState, 'open'>; title: string; kind: TaskKind }): string {
  if (b.state === 'gone') return 'The task this view showed was deleted forever';
  return `${quotedTitle(b.title)} ${b.state === 'done' ? `is ${doneWord(b.kind)}` : 'is in the Trash'}`; // [UI-122]
}

/** [VIEW-17] [PROP-12] The notice above the list, and the problem of a view whose task was deleted forever: the sentence, ended. */
export const branchNoticeText = (b: { state: Exclude<TaskState, 'open'>; title: string; kind: TaskKind }): string =>
  `${branchStatusText(b)}.`;
