// Domain operations on tasks, addressed by id (ADR 077). Every rule about what a write does lives
// here, so the app's commands and the agent's tools (Phase 4) get the same answer. Each runs
// inside the caller's transaction, so a command stays one undo step.
import type { Change } from '@cinnabar/filter';
import type { CoreContext } from '../context';
import { getTask, type Schema } from '../query';
import { completeTaskTx, createTaskTx, openDescendantIds, reopenTaskTx, type NewTask } from '../tasks';
import type { Tx } from '../tx';
import { createTaskInViewTx, getView, isDropTarget } from '../views';

export interface CreateTask extends NewTask {
  /** The view the task is created in: its add rules fill the task in when it can take tasks ([CMD-10], [DROP-07]). */
  viewId?: string | undefined;
  /** [CMD-22] Keep `parentId` even when the view's rules would choose a parent (a task created below another). */
  keepParent?: boolean | undefined;
}

export interface CreatedTask {
  id: string;
  /** What the view's rules changed ([DROP-09]). */
  changes: Change[];
  /** [CMD-20] The view couldn't hold tasks, so the task went to the Inbox instead. */
  inboxInstead: boolean;
}

/**
 * Creates a task ([VIEW-13], [CMD-10], [CMD-19], [CMD-20], [AGENT-10]). In a view that can take tasks,
 * the view's add rules fill it in (a subtask keeps its parent). Otherwise a top-level task goes to
 * the Inbox, unless the input says `inbox: false`; a subtask inherits from its parent.
 */
export async function createTask(tx: Tx, ctx: CoreContext, schema: Schema, input: CreateTask): Promise<CreatedTask> {
  const { viewId, keepParent, ...task } = input;
  const view = viewId === undefined ? undefined : await getView(ctx, viewId);
  if (view && isDropTarget(ctx, schema, view)) {
    return { ...(await createTaskInViewTx(tx, ctx, schema, view, task, { keepParent: keepParent === true })), inboxInstead: false };
  }
  const topLevel = (task.parentId ?? null) === null;
  const id = await createTaskTx(tx, ctx, schema, topLevel ? { ...task, inbox: task.inbox ?? true } : task);
  return { id, changes: [], inboxInstead: view !== undefined && topLevel };
}

/** [TREE-11] What happens to the open subtasks of the tasks being completed. */
export type SubtaskChoice = 'all' | 'only-this';

export type Completed =
  | { completed: string[]; subtasks: number }
  /** Nothing was written: the tasks have open subtasks, and the caller must choose ([TREE-11], [AGENT-11]). */
  | { needsChoice: { tasks: { id: string; title: string }[]; openSubtasks: string[] } };

/**
 * Completes the open tasks among `ids`; done ones are left alone ([CMD-26]). When they have open
 * subtasks (not among `ids`) and `subtasks` isn't given, nothing is written and the result names
 * them: the app asks (ADR 044), the agent chooses ([AGENT-11], Q34). [TREE-12] Never completes a parent.
 */
export async function completeTasks(tx: Tx, ctx: CoreContext, schema: Schema, input: { ids: readonly string[]; subtasks?: SubtaskChoice | undefined }): Promise<Completed> {
  const rows = await Promise.all(input.ids.map((id) => getTask(ctx, schema, id)));
  const open = rows.flatMap((t) => (t?.status === 'open' ? [{ id: t.id, title: String(t.title) }] : []));
  const chosen = new Set(input.ids);
  const below = [...new Set((await Promise.all(open.map((t) => openDescendantIds(ctx, t.id)))).flat())].filter((id) => !chosen.has(id));
  if (below.length && input.subtasks === undefined) return { needsChoice: { tasks: open, openSubtasks: below } };
  const subtasks = input.subtasks ?? 'only-this';
  for (const t of open) await completeTaskTx(tx, ctx, t.id, { subtasks });
  return { completed: open.map((t) => t.id), subtasks: subtasks === 'all' ? below.length : 0 };
}

/** Reopens the tasks; reopening never asks about subtasks ([TREE-11]). */
export async function reopenTasks(tx: Tx, ctx: CoreContext, input: { ids: readonly string[] }): Promise<void> {
  for (const id of input.ids) await reopenTaskTx(tx, ctx, id);
}
