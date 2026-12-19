// What the task commands say that a spec ID words (R-13): a question one asks, and a title that
// counts the selection. Here rather than in each screen, so the phone and the agent say the same.
import type { TaskKind } from '@cinnabar/filter';
import type { CompletionChoice } from '../tasks';
import { kindOf } from '../task-kind';
import type { DeepReadonly } from '../commit-hook';
import type { ChangeSet, Completion } from '../tx';
import { plural, sentence } from '../plural';
import { quotedTitle } from '../title-text';

/**
 * [UI-122] ADR 260 decision 10: a kind's words, one table for every sentence that names completing, reopening or the
 * tasks themselves: a reminder is dismissed where a task is completed. Keyed by every kind, so a new kind doesn't compile
 * until its words are here.
 */
export const KIND_WORDS = {
  task: {
    complete: 'complete',
    completed: 'completed',
    completion: 'completion',
    done: 'done',
    reopen: 'reopen',
    reopened: 'reopened',
    noun: 'task',
    nouns: 'tasks',
  },
  reminder: {
    complete: 'dismiss',
    completed: 'dismissed',
    completion: 'dismissal',
    done: 'dismissed',
    reopen: 'undismiss',
    reopened: 'undismissed',
    noun: 'reminder',
    nouns: 'reminders',
  },
} as const satisfies Record<TaskKind, Record<string, string>>;

/** A kind's words, as one sentence uses them. */
type KindWords = (typeof KIND_WORDS)[TaskKind];

/**
 * [UI-122] What completing these tasks also does to their subtasks, which are tasks: nothing more to say where the tasks
 * are completed as the subtasks are ("Complete X and its …"), and "complete" where they are dismissed.
 */
const subtasksToo = (kind: TaskKind, form: 'complete' | 'completed'): string =>
  KIND_WORDS[kind][form] === KIND_WORDS.task[form] ? '' : ` ${KIND_WORDS.task[form]}`;

/** [TREE-11] The question's words: its title, the question, and its two answers besides Cancel. */
export interface SubtasksQuestion {
  title: string;
  message: string;
  /** The default answer: complete the subtasks too. */
  all: string;
  /** The answer that leaves the subtasks open. */
  only: string;
}

/**
 * [TREE-11] The question for completing tasks that have open subtasks: "Complete “Plan trip” and
 * its 4 open subtasks?" for one task, "Complete 3 tasks and their 7 open subtasks?" for several,
 * with "Complete all" and the choice that leaves the subtasks open ("Only this one", "Only these").
 */
export function completeSubtasksQuestion(choice: CompletionChoice): SubtasksQuestion {
  const subtasks = plural(choice.openSubtasks.length, 'open subtask', 'open subtasks');
  const asked = { title: 'Complete subtasks?', all: 'Complete all' };
  const [one, ...others] = choice.tasks;
  // [UI-122] ADR 260 decisions 10, 11: reminders asked about are dismissed, their subtasks (tasks) completed
  const kind = namedKind(choice.tasks.map((t) => t.kind));
  const and = (what: string, its: string) =>
    `${sentence(KIND_WORDS[kind].complete)} ${what} and${subtasksToo(kind, 'complete')} ${its} ${subtasks}?`;
  if (one && !others.length) return { ...asked, message: and(quotedTitle(one.title), 'its'), only: 'Only this one' };
  return { ...asked, message: and(countOf(choice.tasks.length, kind), 'their'), only: 'Only these' };
}

/**
 * [UI-122] ADR 260 decision 11: the kind a selection's words name: a reminder's when every task named is a reminder, a
 * task's when any is a task (completing is the general act; dismissing, its name for a reminder), and for none.
 */
export const namedKind = (kinds: Iterable<TaskKind>): TaskKind => {
  let any = false;
  for (const k of kinds) {
    if (k === 'task') return 'task';
    any = true;
  }
  return any ? 'reminder' : 'task';
};

/** [UI-122] ADR 260 decision 10: a done task's state as its sentences name it: "done", or a reminder's "dismissed". */
export const doneWord = (kind: TaskKind): KindWords['done'] => KIND_WORDS[kind].done;

/** [UI-122] What takes a done task back, as a sentence names it: "reopen", or a reminder's "undismiss". */
export const reopenWord = (kind: TaskKind): KindWords['reopen'] => KIND_WORDS[kind].reopen;

/** [CMD-63] ADR 260 decision 11: the toggle's title where the selection can't be seen (the palette, the shortcut sheet). */
export const TOGGLE_KIND_TITLE = 'Make reminder or task';

/** [CMD-63] What making the tasks `kind` is called: its menu item and, where the step's change words can't say it, its step. */
export const kindTitle = (kind: TaskKind): string => `Make ${KIND_WORDS[kind].noun}`;

/** [CMD-61] [UI-122] A held row's checkbox: what it takes back, "Undo completion", or a reminder's "Undo dismissal". */
export const undoCompletionTitle = (kind: TaskKind): string => `Undo ${KIND_WORDS[kind].completion}`;

/** [UI-122] How many tasks, or reminders: "3 tasks", "1 reminder". */
export const countOf = (n: number, kind: TaskKind): string => plural(n, KIND_WORDS[kind].noun, KIND_WORDS[kind].nouns);

/**
 * [UI-122] [DATA-58] The kind a step's words name for those of the tasks `ids` it wrote, by `namedKind`: each read from its
 * row in the step (its kind as written, else as stored). A task the step didn't write (one already done, left alone) is
 * not named, so a reminder left alone beside one dismissed never turns the words into a task's.
 */
export function stepKind(set: DeepReadonly<ChangeSet>, ids: Iterable<string>): TaskKind {
  const rows = new Map(set.rows.flatMap((r) => (r.table === 'task' ? [[r.id, r] as const] : [])));
  return namedKind(
    [...ids].flatMap((id) => {
      const r = rows.get(id);
      return r ? [kindOf('kind' in r.after ? r.after.kind : r.original.kind)] : [];
    }),
  );
}

/** [UI-50] [UI-51] Deleting several selected tasks: "Delete 3 tasks". */
export const deleteTasksTitle = (tasks: number): string => `Delete ${plural(tasks, 'task', 'tasks')}`;

/** [UI-51] The bulk pane's heading: "3 tasks selected". */
export const selectedTasksText = (tasks: number): string => `${plural(tasks, 'task', 'tasks')} selected`;

/** [CMD-26] Whether Complete / reopen reopens these tasks: only when none of them is open. */
export const reopensAll = (tasks: readonly { status: string }[]): boolean => !tasks.some((t) => t.status === 'open');

/**
 * [CMD-26] [UI-51] [UI-85] [UI-122] Complete / reopen's verb, as a control labels it: "Reopen" when every task it acts on is
 * done; for reminders (`kind`, the selection's `namedKind`), "Dismiss" and "Undismiss".
 */
export const completeVerb = (
  allDone: boolean,
  kind: TaskKind,
): Capitalize<KindWords['complete'] | KindWords['reopen']> =>
  sentence(allDone ? KIND_WORDS[kind].reopen : KIND_WORDS[kind].complete);

/** [UI-51] [UI-122] The bulk pane's Complete button: "Complete 3 tasks", "Reopen 3 tasks" when all are done, "Dismiss 3 reminders". */
export const completeTasksTitle = (tasks: number, allDone: boolean, kind: TaskKind): string =>
  `${completeVerb(allDone, kind)} ${countOf(tasks, kind)}`;

/** [UI-122] A task's checkbox as a screen reader names it, in either state (its state is `aria-checked`): "Dismiss Dentist". */
export const checkboxLabel = (kind: TaskKind, title: string | undefined): string =>
  `${sentence(KIND_WORDS[kind].complete)} ${title ?? KIND_WORDS[kind].noun}`;

/**
 * [CMD-33] [DATA-58] What a step completed, as its words name it: the completions of the tasks asked for (`selection`),
 * and how many others it completed with them (the open subtasks of "all"). One split for the label and the toast (R-417).
 */
export function completedBy(
  set: DeepReadonly<ChangeSet>,
  selection: readonly string[],
): { asked: Completion[]; others: string[] } {
  const selected = new Set(selection);
  const asked = set.completions.filter((c) => selected.has(c.id));
  return { asked, others: set.completions.flatMap((c) => (selected.has(c.id) ? [] : [c.id])) };
}

/**
 * [CMD-33] [UI-104] [UI-122] "Completed “Plan trip”", "… and 4 subtasks", "Completed 3 tasks": what a completion's label says
 * and its toast starts with (R-417); a title not known reads "a task". Reminders (`kind`, `stepKind`) are dismissed:
 * "Dismissed “Dentist”", "… and completed 4 subtasks", "Dismissed 3 reminders".
 */
export function completedText(
  asked: readonly { id: string }[],
  others: number,
  titleOf: (id: string) => string | undefined,
  kind: TaskKind,
): string {
  const [verb, also] = [sentence(KIND_WORDS[kind].completed), ` and${subtasksToo(kind, 'completed')}`];
  const [only] = asked;
  if (!only || asked.length !== 1) return `${verb} ${countOf(asked.length, kind)}`;
  const title = titleOf(only.id);
  const what = title === undefined ? `a ${kind}` : quotedTitle(title);
  return `${verb} ${what}${others ? `${also} ${plural(others, 'subtask', 'subtasks')}` : ''}`;
}
