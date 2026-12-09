// The task commands that make a task, from the entry row, or edit one in its row and save it ([CMD-44]). `createDefaultRegistry` adds each group where the palette lists it.
import type { QuickValues } from '../quick-entry';
import { createTask, editTaskInRow, type CreateTask, type CreatedTask } from '../operations/tasks';
import { getTask } from '../query';
import { newTaskInputAt } from '../typed-tasks';
import type { RowSave } from './args';
import { notEditing, ui, type Add } from './kit';
import type { RunContext } from './registry';
import { updateSelection } from './selection-update';
import { undoable } from './undoable';
import { createdNote, editedLabel, fieldStepLabel, newTaskLabel, wentTo } from './step-events';
import { builtinName } from '@cinnabar/filter';
import { oneLineName } from '../one-line';

/**
 * [CMD-44] Saves the row editor's edit of one task: the title alone as a rename; otherwise the fields, and
 * the title only when the person changed it (ADR 126). The undo step is named for the task's title.
 */
async function saveRowEdit(ctx: RunContext, id: string, edit: RowSave): Promise<void> {
  if (!edit.values && !edit.clear)
    return edit.title === undefined
      ? undefined
      : updateSelection(ctx, fieldStepLabel('title', builtinName), { title: edit.title });
  const schema = await ctx.schema();
  const title =
    edit.title === undefined ? ((await getTask(ctx.core, schema, id))?.title ?? '') : oneLineName(edit.title); // [DATA-68] as stored
  await undoable(ctx, editedLabel([title]), (tx) => editTaskInRow(tx, ctx.core, schema, { id, edit }));
}

/**
 * Creates a task in the open view through core's operation (ADR 077), which holds every rule about it. ADR 229 decision 5:
 * its step says "New subtask" when the task has a parent, else "New task", whichever command made it.
 */
async function newTask(ctx: RunContext, input: CreateTask) {
  const schema = await ctx.schema();
  let made: CreatedTask | undefined;
  let step = '';
  await undoable(
    ctx,
    (set) => (step = newTaskLabel(set, made?.id, oneLineName(input.title))),
    async (tx) => {
      made = await createTask(tx, ctx.core, schema, { ...input, viewId: ctx.view?.id });
    },
  );
  const { id, inboxInstead, repeat } = made as CreatedTask;
  const went = inboxInstead ? { name: await wentTo(ctx.core, schema, id, ctx.view), from: ctx.view?.name } : undefined; // [CMD-20]
  const note = createdNote({ label: step, wentTo: went, repeat }); // [CMD-60] the note ends in its repeat
  ctx.notify({ type: 'created', kind: 'task', id, ...(note === undefined ? {} : { note }) });
}

/** `position`: first or last among the top-level tasks ([CMD-29]); last when not given. [VIEW-18] ADR 212 decision 5: `group`, the entry row's. */
const newTopLevel = async (
  ctx: RunContext,
  typed: { title: string; values?: QuickValues | undefined; group?: string | undefined },
  position?: 'first' | 'last',
) =>
  newTask(ctx, {
    ...(await newTaskInputAt(ctx.core, await ctx.schema(), { kind: 'top' }, typed)),
    ...(position ? { position } : {}),
  });

/** [CMD-29] [CMD-22] [CMD-19] ⌘N, N and ⇧N: a task, one at this level, a subtask. */
export function addNewTaskCommands(add: Add): void {
  add({
    id: 'task.new',
    lingers: false,
    title: 'New task',
    keys: [{ keys: 'Mod+N' }],
    run: async (ctx, args) =>
      args?.title
        ? newTopLevel(ctx, { title: args.title, values: args.values, group: args.group }, args.position)
        : ui(ctx).promptNewTask('task'),
  });
  add({
    id: 'task.newBelow',
    lingers: false,
    title: 'New task at this level',
    keys: [{ keys: 'N', when: notEditing }],
    // [CMD-22] Under the same parent as the one selected task, below it or where the sort puts it; otherwise like ⌘N.
    run: async (ctx, args) => {
      const one = ctx.selection.length === 1 ? (ctx.selection[0] as string) : null;
      if (!args?.title) return ui(ctx).promptNewTask(one ? 'below' : 'task');
      const typed = { title: args.title, values: args.values, group: args.group };
      if (!one) return newTopLevel(ctx, typed);
      const input = await newTaskInputAt(ctx.core, await ctx.schema(), { kind: 'below', after: one }, typed);
      return newTask(ctx, { ...input, position: { after: one } });
    },
  });
  add({
    id: 'task.newSubtask',
    lingers: false,
    title: 'New subtask',
    keys: [{ keys: 'Shift+N', when: notEditing }],
    when: (ctx) => ctx.selection.length === 1,
    run: async (ctx, args) => {
      if (!args?.title) return ui(ctx).promptNewTask('subtask');
      // [CMD-19] The parent's first subtask unless told otherwise ([CMD-29]).
      const parent = ctx.selection[0] as string;
      const input = await newTaskInputAt(
        ctx.core,
        await ctx.schema(),
        { kind: 'subtask', parent },
        { title: args.title, values: args.values, group: args.group },
      );
      return newTask(ctx, { ...input, position: args.position ?? 'first' });
    },
  });
}

/** [UI-69] [CMD-44] Enter: edit the task in its row, and save it. */
export function addRenameCommand(add: Add): void {
  add({
    id: 'task.rename',
    lingers: true,
    title: 'Edit in the row',
    keys: [{ keys: 'Enter', when: notEditing }],
    when: (ctx) => ctx.selection.length === 1,
    // [UI-69] Without arguments it opens the row editor; [CMD-44] with them it saves the fields, and the title only when
    // the person changed it (ADR 126: another device's rename survives a date change).
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).startRename();
      return saveRowEdit(ctx, ctx.selection[0] as string, args);
    },
  });
}
