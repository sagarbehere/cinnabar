// The same change to every selected task, as one undo step (`updateTasks`, ADR 077): what the task commands share.
import { updateTasks, type TaskUpdate } from '../operations/tasks';
import type { RunContext } from './registry';
import { stepLabel } from './step-words';
import { undoable } from './undoable';

/** ADR 229: its label is what the step changed, in the words every change of a value has, else `label`. */
export const updateSelection = async (ctx: RunContext, label: string, patch: TaskUpdate) =>
  undoable(ctx, await stepLabel(ctx, ctx.selection, label), async (tx) => {
    const schema = await ctx.schema();
    await updateTasks(tx, ctx.core, schema, { ids: ctx.selection, patch }); // B-96: the selection read together
  });
