// The same change to every selected task, as one undo step (`updateTask`, ADR 077): what the task commands share.
import { updateTask, type TaskUpdate } from '../operations/tasks';
import type { RunContext } from './registry';
import { undoable } from './undoable';

export const updateSelection = (ctx: RunContext, label: string, patch: TaskUpdate) => undoable(ctx, label, async (tx) => {
  const schema = await ctx.schema();
  for (const id of ctx.selection) await updateTask(tx, ctx.core, schema, { id, patch });
});
