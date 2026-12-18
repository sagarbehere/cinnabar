// ADR 229, ADR 250 decision 5: what a step says, made once for the app's commands and the agent's steps. The events a
// step emits (`CommandEvent`, which `toastFor` words) and the labels the undo history keeps, from what the operation
// returned and what the step wrote, never from a command's context: `undoable` and the commands emit them as they ran,
// the agent's step composes the same (`describeLabel`).
import type { CoreContext } from '../context';
import { destinationName, destinationsOf } from '../destinations';
import { builtinViewId } from '../ids';
import { builtinName, DATE_FIELDS, DATE_GROUPS, isFlagField, type TaskKind } from '@cinnabar/filter';
import { regroupedText, type GroupBy, type GroupSchema } from '../grouping';
import { plural } from '../plural';
import { tagUsage } from '../tags';
import { SAVED_VIEWS, sidebarOrder } from '../sidebar-order';
import type { Schema } from '../query';
import { loadSidebarGroups, loadViews, type View } from '../views';
import type { RepeatSet } from '../operations/repeats';
import type { DeepReadonly } from '../commit-hook';
import type { ChangeSet, Completion } from '../tx';
import { quotedTitle } from '../title-text';
import { repeatsText } from '../repeat-phrase';
import { named } from './kit';
import type { CommandEvent, SeriesStep } from './registry';
import { completedBy, completedText, stepKind } from './task-words';
import { dropChangedText } from './toasts';
import type { ToastWords } from './toast-words';
import type { ViewApplyResult } from '../into-view';
import type { UndoEntry } from './undo';

/** [UI-104] The outcomes a toast words as a series': moved on, its last, or without its anchor's own date. */
const SERIES_OUTCOMES: ReadonlySet<Completion['outcome']> = new Set(['advanced', 'ended', 'inert']);

/**
 * [UI-104] ADR 204 decision 20: a recorded step that completed a series says how it moved (a drop too), with the step's
 * `handle` ([CMD-61], which the app's hold follows); `selection` the tasks asked for, the rest completed with them.
 */
export function completionSeriesEvent(
  set: DeepReadonly<ChangeSet>,
  selection: readonly string[],
  handle: UndoEntry | undefined,
): CommandEvent | undefined {
  if (!handle) return undefined;
  const { asked, others } = completedBy(set, selection);
  return asked.some((c) => SERIES_OUTCOMES.has(c.outcome))
    ? { type: 'series', step: 'completed', asked, others, kind: stepKind(set, selection), handle }
    : undefined;
}

/** [UI-104] How many of a repeat's tasks it set (not those that already repeated so). */
const setCount = (set: readonly RepeatSet[]) => set.filter((s) => s.outcome === 'set').length;

/** [UI-104] Whether a step's outcome names a series: a reopening or a deletion only when one of its tasks is, or was, one. */
function movesASeries(step: Exclude<SeriesStep, { step: 'completed' }>): boolean {
  if (step.step === 'reopened') return step.reopened.some((r) => r.series !== null);
  return step.step === 'deleted' ? step.repeating > 0 : true;
}

/**
 * [UI-104] The event of a step whose operation says how its series moved: once it was recorded (`recorded`) and moved one;
 * or a repeat set on tasks that all repeated so already, which wrote nothing and says so without Undo.
 */
export function seriesStepEvent(
  step: Exclude<SeriesStep, { step: 'completed' }>,
  recorded: boolean,
): CommandEvent | undefined {
  const already = step.step === 'set' && setCount(step.set) === 0;
  return (recorded && movesASeries(step)) || already ? { type: 'series', ...step } : undefined;
}

/** [CMD-58] *Skip this one*'s step: "Skipped “Water plants”", "Skipped 3 tasks". */
export const skippedLabel = (skipped: readonly { title: string }[]): string => {
  const [only] = skipped;
  return skipped.length === 1 && only
    ? named('Skipped', only.title)
    : `Skipped ${plural(skipped.length, 'task', 'tasks')}`;
};

/** [CMD-58] *Repeat…*'s step. */
export const SET_REPEAT_LABEL = 'Set repeat';

/** [CMD-58] *Remove repeat*'s step: "Removed repeat", "Removed 3 repeats". */
export const removedRepeatLabel = (n: number): string =>
  n === 1 ? 'Removed repeat' : `Removed ${plural(n, 'repeat', 'repeats')}`;

/** [CMD-26] [UI-122] Reopening's step: "Reopened “Plan trip”", "Reopened 3 tasks"; reminders' (`kind`), "Undismissed …". */
export const reopenedLabel = (titles: readonly string[], kind: TaskKind): string => {
  const [only] = titles;
  const verb = kind === 'reminder' ? 'Undismissed' : 'Reopened';
  if (titles.length === 1 && only !== undefined) return named(verb, only);
  return `${verb} ${kind === 'reminder' ? plural(titles.length, 'reminder', 'reminders') : plural(titles.length, 'task', 'tasks')}`;
};

/** [CMD-23] Deleting's step: the task's title, or how many, and the subtasks that went with them. */
export function deletedLabel(
  gone: { deleted: readonly string[]; subtasks: number },
  titleOf: (id: string) => string | undefined,
): string {
  const [top] = gone.deleted;
  const title = gone.deleted.length === 1 && top ? titleOf(top) : undefined;
  const what = title === undefined ? plural(gone.deleted.length, 'task', 'tasks') : quotedTitle(title); // a title, or how many: never a word quoted as one
  return `Deleted ${what}${gone.subtasks ? ` and ${plural(gone.subtasks, 'subtask', 'subtasks')}` : ''}`;
}

/** ADR 229 decision 5: a new task's step, "New subtask “X”" when the task has a parent (read from the step's row), else "New task “X”". */
export function newTaskLabel(set: DeepReadonly<ChangeSet>, id: string | undefined, title: string): string {
  const row = set.rows.find((r) => r.table === 'task' && r.id === id); // the task made, not one made with it
  return named(row?.after.parent_id ? 'New subtask' : 'New task', title);
}

/**
 * [CMD-20] [CMD-60] A new task's note: where it went when the view it was added in couldn't hold it (`wentTo`, the
 * view's name `from`), and its repeat ("New task “X” · repeats every week"); none when neither.
 */
export function createdNote(o: {
  label: string;
  wentTo?: { name: string; from: string | undefined } | undefined;
  repeat?: string | undefined;
}): string | undefined {
  const instead = o.wentTo ? `Added to ${o.wentTo.name}: ${o.wentTo.from} can’t hold new tasks` : undefined;
  return o.repeat === undefined ? instead : `${instead ?? o.label} · ${repeatsText(o.repeat)}`;
}

/**
 * [CMD-20] Where a new task the view it was added in (`from`) couldn't hold went: the Inbox when the Inbox shows it, pinned
 * or not ([VIEW-16]); else the first other view, in sidebar order, that shows it ([UI-42]). Read after the step, with the
 * schema read before it.
 */
export async function wentTo(core: CoreContext, schema: Schema, id: string, from: View | undefined): Promise<string> {
  const saved = await loadViews(core);
  const inboxId = builtinViewId(core, 'inbox');
  const views = [
    ...saved.filter((v) => v.id === inboxId),
    ...sidebarOrder(saved, await loadSidebarGroups(core)).inOrder.filter((v) => v.id !== inboxId),
  ];
  const went = (await destinationsOf(core, schema, [id], { views, from, narrowed: false })).get(id);
  return destinationName(went ?? { kind: 'none' });
}

/** ADR 229 decision 4: a move that changed nothing says so, without Undo. */
export const ALREADY_THERE = 'Already there: nothing changed.';

/**
 * ADR 229: a change of one field of the tasks, where the words of a value's change can't say it (a title, the notes, a time
 * alone), as the command that changes that field names its step: "Rename", "Edit notes", "Set due date", "Inbox",
 * "Set Priority" (`nameOf`, a property's name now). A date's time is its date's.
 */
export function fieldStepLabel(field: string, nameOf: (field: string) => string): string {
  if (field === 'title') return 'Rename';
  if (field === 'notes') return 'Edit notes';
  const date = DATE_FIELDS.find((f) => f === field || DATE_GROUPS[f].time === field);
  if (date) return `Set ${builtinName(date).toLowerCase()}`;
  return isFlagField(field) ? builtinName(field) : `Set ${nameOf(field.replace(/^props\./, ''))}`; // a property as `update_task` names it, `props.<key>`
}

/** [CMD-44] An edit of several fields: "Edited “Plan trip”" (its title after the step), "Edited 3 tasks". */
export const editedLabel = (titles: readonly string[]): string => {
  const [only] = titles;
  return titles.length === 1 && only !== undefined
    ? named('Edited', only)
    : `Edited ${plural(titles.length, 'task', 'tasks')}`;
};

/** [CMD-33] A completion's step: the tasks asked for (and the open subtasks completed with them), or how many; '' for none. */
export function completedLabel(
  set: DeepReadonly<ChangeSet>,
  selection: readonly string[],
  titleOf: (id: string) => string | undefined,
): string {
  const { asked, others } = completedBy(set, selection); // a task not asked for is a subtask completed with one
  return asked.length ? completedText(asked, others.length, titleOf, stepKind(set, selection)) : '';
}

/**
 * [DROP-09] A move to a view's step where the change words can't say it: what its plan changed, else "Move to Today";
 * `moved` the plan's results, or only the view (a question, which names no change).
 */
export const movedToViewLabel = (
  moved: { viewName: string; results: readonly ViewApplyResult[] } | { name: string },
  words: ToastWords,
): string =>
  'results' in moved ? (dropChangedText(moved, words) ?? `Move to ${moved.viewName}`) : `Move to ${moved.name}`;

/** [TREE-16] Restoring a task from the Trash: "Restored “Plan trip”" (its title as the schema read before knows it). */
export const restoredLabel = (title: string): string => named('Restored', title);

/** [UI-65] How many live tasks have a tag, as Settings → Tags counts them (`tagUsage`): what its rename and deletion say. */
export const tagStepCount = async (core: CoreContext, tag: string): Promise<number> =>
  (await tagUsage(core)).find((u) => u.tag === tag)?.tasks ?? 0;

/** [UI-65] A tag renamed on every task that has it: "Renamed #wrk to #work · 3 tasks". */
export const renamedTagLabel = (from: string, to: string, tasks: number): string =>
  `Renamed #${from} to #${to} · ${plural(tasks, 'task', 'tasks')}`;

/** [UI-65] A tag deleted from every task: "Deleted #wrk from 3 tasks". */
export const deletedTagLabel = (tag: string, tasks: number): string =>
  `Deleted #${tag} from ${plural(tasks, 'task', 'tasks')}`;

/** [VIEW-01] The view steps' words: a new view, the editor's save, a deletion. */
export const NEW_VIEW_LABEL = 'New view';
export const EDIT_VIEW_LABEL = 'Edit view';
export const DELETE_VIEW_LABEL = 'Delete view';

/** [VIEW-01] ADR 228: a view's icon changed, named with the view. */
export const iconChangedLabel = (view: string): string => `Changed the icon of “${view}”`;

/** [VIEW-16] Pinning or unpinning a view. */
export const pinnedLabel = (pinned: boolean): string => (pinned ? 'Pin view' : 'Unpin view');

/**
 * [VIEW-01] An edit of a view's fields, as the command that changes that one field names it (its icon, its grouping, its
 * pinning), else as the editor's save does: "Edit view".
 */
export function viewEditLabel(view: string, set: Readonly<Record<string, unknown>>, schema: GroupSchema): string {
  const fields = Object.keys(set).filter((f) => set[f] !== undefined);
  const [only] = fields;
  if (fields.length !== 1) return EDIT_VIEW_LABEL;
  if (only === 'icon') return iconChangedLabel(view);
  if (only === 'group_by') return regroupedText(view, set.group_by as GroupBy, schema);
  return only === 'pinned' ? pinnedLabel(set.pinned === true) : EDIT_VIEW_LABEL;
}

/** [CMD-62] "Moved “Garden” to Home": a view's step when it changes section (null: Saved views). */
export const movedToText = (
  view: string,
  group: string | null,
  groups: readonly { id: string; name: string }[],
): string => `Moved “${view}” to ${group === null ? SAVED_VIEWS : groups.find((g) => g.id === group)?.name}`; // none: the move refuses it

/** [PROP-05] A property's edit (its options added, relabelled or reordered among them). */
export const EDIT_PROPERTY_LABEL = 'Edit property';
