// What the task commands say that a spec ID words (R-13): a question one asks, and a title that
// counts the selection. Here rather than in each screen, so the phone and the agent say the same.
import type { CompletionChoice } from '../operations/tasks';
import { plural } from '../plural';

/**
 * [TREE-11] The question for completing tasks that have open subtasks: "Complete “Plan trip” and
 * its 4 open subtasks?" for one task, "Complete 3 tasks and their 7 open subtasks?" for several,
 * and the label of the choice that leaves the subtasks open ("Only this one", "Only these").
 */
export function completeSubtasksQuestion(choice: CompletionChoice): { message: string; only: string } {
  const subtasks = plural(choice.openSubtasks.length, 'open subtask', 'open subtasks');
  const [one, ...others] = choice.tasks;
  if (one && !others.length) return { message: `Complete “${one.title}” and its ${subtasks}?`, only: 'Only this one' };
  return { message: `Complete ${plural(choice.tasks.length, 'task', 'tasks')} and their ${subtasks}?`, only: 'Only these' };
}

/** [UI-50] [UI-51] Deleting several selected tasks: "Delete 3 tasks". */
export const deleteTasksTitle = (tasks: number): string => `Delete ${plural(tasks, 'task', 'tasks')}`;

/** [UI-51] The bulk pane's heading: "3 tasks selected". */
export const selectedTasksText = (tasks: number): string => `${plural(tasks, 'task', 'tasks')} selected`;

/** [UI-51] The bulk pane's Complete button: "Complete 3 tasks", or "Reopen 3 tasks" when all are done. */
export const completeTasksTitle = (tasks: number, allDone: boolean): string => `${allDone ? 'Reopen' : 'Complete'} ${plural(tasks, 'task', 'tasks')}`;
