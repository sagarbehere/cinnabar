// [AGENT-39] [TREE-13] ADR 250 decision 4: `move_task`, `move_to_view`, `delete_task`, `restore_task`, each through the
// operation the app's drop, *Move to…*, Delete and the Trash's Restore run. A view's rule that completes a task with
// open subtasks asks as `complete_task` does; `move_to_view`'s dry run reads the plan the move makes.
import type { AgentStep } from '../../commands/describe-step';
import type { CoreContext } from '../../context';
import type { Position } from '../../ordering';
import { previewMoveToView } from '../../into-view';
import { deleteTasks, moveTasks, moveToView } from '../../operations/tasks';
import { restoreTask } from '../../operations/trash';
import type { Schema } from '../../query';
import type { SubtaskChoice } from '../../tasks';
import type { Tx } from '../../tx';
import { refused, type StepRefusal } from '../checks';
import { subtasksChoiceText } from '../words';

/** [AGENT-39] `move_task`'s input: the new parent (null: the top level), and a place among its subtasks. */
export interface MoveTaskInput {
  ids: readonly string[];
  parent_id: string | null;
  after?: string | undefined;
  before?: string | undefined;
}

/** [AGENT-39] `move_to_view`'s input. */
export interface MoveToViewInput {
  ids: readonly string[];
  view_id: string;
  subtasks?: SubtaskChoice | undefined;
}

/** `delete_task`'s input: the tasks go to the Trash with their subtasks, never forever ([TREE-13]). */
export interface DeleteTaskInput {
  ids: readonly string[];
}

/** `restore_task`'s input: a task in the Trash, back with its branch. */
export interface RestoreTaskInput {
  id: string;
}

/** [AGENT-39] [TREE-02] `move_task`'s step: as a drop moves them, the block keeping its order. */
export async function moveTaskStep(
  tx: Tx,
  ctx: CoreContext,
  _schema: Schema,
  input: MoveTaskInput,
): Promise<AgentStep | StepRefusal> {
  if (input.after !== undefined && input.before !== undefined)
    return refused('input', 'Give after or before, one of them.');
  const position: Position | undefined =
    input.after !== undefined
      ? { after: input.after }
      : input.before !== undefined
        ? { before: input.before }
        : undefined;
  await moveTasks(tx, ctx, { ids: input.ids, parent: input.parent_id, position });
  return { kind: 'moved', ids: input.ids };
}

/** [AGENT-39] [DROP-01] `move_to_view`'s step: the view's rules, as *Move to…* applies them; a completing rule may ask. */
export async function moveToViewStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: MoveToViewInput,
): Promise<AgentStep | StepRefusal> {
  const moved = await moveToView(tx, ctx, schema, { ids: input.ids, viewId: input.view_id, subtasks: input.subtasks });
  if ('needsChoice' in moved)
    return refused('choice', subtasksChoiceText(moved.needsChoice, 'move_to_view'), {
      ids: moved.needsChoice.openSubtasks,
    });
  return { kind: 'movedToView', ids: input.ids, moved };
}

/** [AGENT-39] `move_to_view`'s dry run: what the view's rules would change for each task, writing nothing. */
export const previewMoveToViewStep = (ctx: CoreContext, schema: Schema, input: MoveToViewInput) =>
  previewMoveToView(ctx, schema, { ids: input.ids, viewId: input.view_id });

/** [TREE-13] [CMD-23] `delete_task`'s step: to the Trash with their subtasks, as Delete moves them. */
export async function deleteTaskStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: DeleteTaskInput,
): Promise<AgentStep | StepRefusal> {
  return { kind: 'deleted', gone: await deleteTasks(tx, ctx, schema, { ids: input.ids }) };
}

/** [TREE-13] `restore_task`'s step: the task back from the Trash with its branch, as the Trash's Restore brings it. */
export async function restoreTaskStep(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: RestoreTaskInput,
): Promise<AgentStep | StepRefusal> {
  await restoreTask(tx, ctx, { id: input.id });
  return { kind: 'restored', title: schema.taskState?.(input.id).title ?? '' };
}
