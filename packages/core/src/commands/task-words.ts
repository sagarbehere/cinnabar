// What the task commands say that a spec ID words (R-13): a question one asks, and a title that
// counts the selection. Here rather than in each screen, so the phone and the agent say the same.
import type { CompletionChoice } from '../tasks';
import type { DeepReadonly } from '../commit-hook';
import type { ChangeSet, Completion } from '../tx';
import { plural } from '../plural';
import { quotedTitle } from '../title-text';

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
  if (one && !others.length)
    return { ...asked, message: `Complete ${quotedTitle(one.title)} and its ${subtasks}?`, only: 'Only this one' };
  return {
    ...asked,
    message: `Complete ${plural(choice.tasks.length, 'task', 'tasks')} and their ${subtasks}?`,
    only: 'Only these',
  };
}

/** [UI-50] [UI-51] Deleting several selected tasks: "Delete 3 tasks". */
export const deleteTasksTitle = (tasks: number): string => `Delete ${plural(tasks, 'task', 'tasks')}`;

/** [UI-51] The bulk pane's heading: "3 tasks selected". */
export const selectedTasksText = (tasks: number): string => `${plural(tasks, 'task', 'tasks')} selected`;

/** [CMD-26] Whether Complete / reopen reopens these tasks: only when none of them is open. */
export const reopensAll = (tasks: readonly { status: string }[]): boolean => !tasks.some((t) => t.status === 'open');

/** [CMD-26] [UI-51] [UI-85] Complete / reopen's verb, as a control labels it: "Reopen" when every task it acts on is done. */
export const completeVerb = (allDone: boolean): 'Complete' | 'Reopen' => (allDone ? 'Reopen' : 'Complete');

/** [UI-51] The bulk pane's Complete button: "Complete 3 tasks", or "Reopen 3 tasks" when all are done. */
export const completeTasksTitle = (tasks: number, allDone: boolean): string =>
  `${completeVerb(allDone)} ${plural(tasks, 'task', 'tasks')}`;

/** [UI-61] A task's checkbox as a screen reader names it, in either state (its state is `aria-checked`): "Complete Dentist". */
export const checkboxLabel = (title: string | undefined): string => `Complete ${title ?? 'task'}`;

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
 * [CMD-33] [UI-104] "Completed “Plan trip”", "… and 4 subtasks", "Completed 3 tasks": what a completion's label says and
 * its toast starts with (R-417); a title not known reads "a task".
 */
export function completedText(
  asked: readonly { id: string }[],
  others: number,
  titleOf: (id: string) => string | undefined,
): string {
  const [only] = asked;
  if (!only || asked.length !== 1) return `Completed ${plural(asked.length, 'task', 'tasks')}`;
  const title = titleOf(only.id);
  return `Completed ${title === undefined ? 'a task' : quotedTitle(title)}${others ? ` and ${plural(others, 'subtask', 'subtasks')}` : ''}`;
}
