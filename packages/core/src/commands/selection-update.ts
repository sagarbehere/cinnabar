// The same change to every selected task, as one undo step (`updateTasks`, ADR 077): what the task commands share.
import { updateTasks, type TaskUpdate } from '../operations/tasks';
import type { RunContext } from './registry';
import { undoable } from './undoable';

export const updateSelection = (ctx: RunContext, label: string, patch: TaskUpdate) =>
  undoable(ctx, label, async (tx) => {
    const schema = await ctx.schema();
    await updateTasks(tx, ctx.core, schema, { ids: ctx.selection, patch }); // B-96: the selection read together
  });
