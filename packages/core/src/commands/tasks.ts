// The task commands ([CMD-07]): creating, editing in the row, the tree, completing, moving, dates, tags, notes,
// deleting, pinning and dragging (R-155). `createDefaultRegistry` adds each group where the palette lists it.
import { builtinName, DATE_FIELDS, DATE_GROUPS, type DateField } from '@cinnabar/filter';
import { plural } from '../plural';
import { ordersByHand } from '../sorting';
import { drawnTimedAll } from '../drawn';
import { newTaskPlace, isDropTarget } from '../into-view';
import { getView, loadViews, type View } from '../views';
import { createSidebarGroup, pinTaskAsView } from '../operations/views';
import {
  changeTags, completeTasks, createTask, deleteTasks, dropTasks, editTaskInRow, indentTasks, moveAmongSiblings, moveTasks, moveToView, outdentTasks, reopenTasks, type Completed, type CreateTask, type CreatedTask,
} from '../operations/tasks';
import { descendantsOfAll, getTask, openTaskTitles } from '../query';
import type { QuickValues } from '../quick-entry';
import { newTaskInputAt } from '../typed-tasks';
import type { RowSave } from './args';
import { updateSelection } from './selection-update';
import type { CommandContext, RunContext } from './registry';
import { hasSelection, named, notEditing, ui, viewCommand, type Add } from './kit';
import { completedBy, completedText, completeSubtasksQuestion, reopensAll } from './task-words';
import { liveTaskStates } from '../tasks';
import type { ChangeSet } from '../tx';
import { undoable, undoableSeries } from './undoable';
import { quotedTitle } from '../title-text';
import { repeatsText } from '../repeat-phrase';
import { groupDropOf, groupDropText, intoGroup, withGroupValue, writeGroupValue } from '../group-drop';


/**
 * [CMD-44] Saves the row editor's edit of one task: the title alone as a rename; otherwise the fields, and
 * the title only when the person changed it (ADR 126). The undo step is named for the task's title.
 */
async function saveRowEdit(ctx: RunContext, id: string, edit: RowSave): Promise<void> {
  if (!edit.values && !edit.clear) return edit.title === undefined ? undefined : updateSelection(ctx, 'Rename', { title: edit.title });
  const schema = await ctx.schema();
  const title = edit.title ?? (await getTask(ctx.core, schema, id))?.title ?? '';
  await undoable(ctx, named('Edited', title), (tx) => editTaskInRow(tx, ctx.core, schema, { id, edit }));
}

/** "Move to…" targets: any task (reparent) or a view that can take drops ([CMD-11], [DROP-07]). */
export async function moveToTargets(ctx: CommandContext): Promise<{ tasks: { id: string; title: string }[]; views: View[] }> {
  const schema = await ctx.schema();
  // [CMD-11] [TREE-03] Outside the selection's branches: a task can't move into its own subtree.
  const branches = new Set([...ctx.selection, ...(await descendantsOfAll(ctx.core, ctx.selection))]);
  const tasks = (await openTaskTitles(ctx.core)).filter((t) => !branches.has(t.id));
  const views = (await loadViews(ctx.core)).filter((v) => isDropTarget(ctx.core, schema, v));
  return { tasks, views };
}

/** [CMD-07] [UI-61] The command that sets each built-in date and its key: the panes' date rows run it (R-67). */
export const DATE_FIELD_COMMANDS: Readonly<Record<DateField, { command: 'task.setDoDate' | 'task.setDueDate' | 'task.setDeadline'; keys: string }>> = {
  do_date: { command: 'task.setDoDate', keys: 'D' },
  due_date: { command: 'task.setDueDate', keys: 'Shift+D' },
  deadline: { command: 'task.setDeadline', keys: 'Shift+L' },
};

/** [CMD-29] [CMD-22] [CMD-19] ⌘N, N and ⇧N: a task, one at this level, a subtask. */
export function addNewTaskCommands(add: Add): void {
  /** Creates a task in the open view through core's operation (ADR 077), which holds every rule about it. */
  async function newTask(ctx: RunContext, label: string, input: CreateTask) {
    const schema = await ctx.schema();
    let made: CreatedTask | undefined;
    const step = named(label, input.title);
    await undoable(ctx, step, async (tx) => {
      made = await createTask(tx, ctx.core, schema, { ...input, viewId: ctx.view?.id });
    });
    const { id, inboxInstead, repeat } = made as CreatedTask;
    const inbox = inboxInstead ? `Added to Inbox: ${ctx.view?.name} can’t hold new tasks` : undefined; // [CMD-20]
    const note = repeat === undefined ? inbox : `${inbox ?? step} · ${repeatsText(repeat)}`; // [CMD-60] the note ends in its repeat
    ctx.notify({ type: 'created', kind: 'task', id, ...(note === undefined ? {} : { note }) });
  }
  /** [VIEW-18] ADR 212 decision 5: what was typed, with the value of the group the entry row is drawn in (`withGroupValue`). */
  const typedIn = async (ctx: RunContext, args: { values?: QuickValues; group?: string }, parentId: string | null | 'top') => {
    const schema = await ctx.schema();
    // a top-level task's parent is the one its view's rules give it (a task's pinned view: that task; review F5 of 9f0b8a6)
    const parent = parentId !== 'top' ? parentId : ctx.view ? (await newTaskPlace(ctx.core, schema, ctx.view)).parent : null;
    return withGroupValue(ctx.core, schema, { view: ctx.view, group: args.group, values: args.values, parentId: parent });
  };
  /** `position`: first or last among the top-level tasks ([CMD-29]); last when not given. */
  const newTopLevel = async (ctx: RunContext, title: string, position?: 'first' | 'last', values?: QuickValues) =>
    newTask(ctx, 'New task', { ...(await newTaskInputAt(ctx.core, await ctx.schema(), { kind: 'top' }, { title, values })), ...(position ? { position } : {}) });
  add({
    id: 'task.new',
    lingers: false,
    title: 'New task',
    keys: [{ keys: 'Mod+N' }],
    run: async (ctx, args) => (args?.title ? newTopLevel(ctx, args.title, args.position, await typedIn(ctx, args, 'top')) : ui(ctx).promptNewTask('task')),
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
      if (!one) return newTopLevel(ctx, args.title, undefined, await typedIn(ctx, args, 'top'));
      const sibling = await getTask(ctx.core, await ctx.schema(), one);
      const values = await typedIn(ctx, args, sibling?.parent_id ?? null);
      const input = await newTaskInputAt(ctx.core, await ctx.schema(), { kind: 'below', after: one }, { title: args.title, values });
      return newTask(ctx, 'New task', { ...input, position: { after: one } });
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
      const input = await newTaskInputAt(ctx.core, await ctx.schema(), { kind: 'subtask', parent }, { title: args.title, values: await typedIn(ctx, args, parent) });
      return newTask(ctx, 'New subtask', { ...input, position: args.position ?? 'first' });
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

/** [CMD-12] [CMD-09] Indent, outdent, and moving among siblings. */
export function addStructureCommands(add: Add): void {
  add({
    id: 'task.indent',
    lingers: true,
    title: 'Indent',
    // [CMD-12] Tab only when no text field is being edited.
    keys: [{ keys: 'Mod+]' }, { keys: 'Tab', when: notEditing }],
    when: hasSelection,
    run: (ctx) => undoable(ctx, 'Indent', (tx) => indentTasks(tx, ctx.core, { ids: ctx.selection, drawn: ctx.drawn })),
  });
  add({
    id: 'task.outdent',
    lingers: true,
    title: 'Outdent',
    keys: [{ keys: 'Mod+[' }, { keys: 'Shift+Tab', when: notEditing }],
    when: hasSelection,
    run: (ctx) => undoable(ctx, 'Outdent', (tx) => outdentTasks(tx, ctx.core, { ids: ctx.selection, drawn: ctx.drawn })),
  });

  for (const [id, title, keys, direction] of [
    ['task.moveUp', 'Move up among siblings', 'Alt+ArrowUp', -1],
    ['task.moveDown', 'Move down among siblings', 'Alt+ArrowDown', 1],
  ] as const) {
    add(viewCommand({
      // [CMD-09] A view sorted by hand, one task not in its "At a time" section ([VIEW-20]): offered only then; the operation refuses another sort itself.
      id, title, keys: [{ keys }], when: (ctx) => ordersByHand(ctx.view) && ctx.selection.length === 1 && !(ctx.drawn && drawnTimedAll(ctx.drawn).has(ctx.selection[0] as string)),
      lingers: true,
      run: (ctx) => undoable(ctx, title, (tx) => moveAmongSiblings(tx, ctx.core, { id: ctx.selection[0] as string, direction, view: ctx.view, drawn: ctx.drawn })),
    }));
  }
}

/** [CMD-26] [CMD-11] Completing or reopening, and Move to…. */
export function addCompleteAndMoveCommands(add: Add): void {
  add({
    id: 'task.toggleComplete',
    lingers: 'completion', // [CMD-33] ADR 192
    title: 'Complete / reopen',
    keys: [{ keys: 'X', when: notEditing }, { keys: 'Mod+.' }],
    when: hasSelection,
    run: async (ctx, args) => {
      const schema = await ctx.schema();
      // R-319, B-85: the selection read once (ids, titles, statuses), not one decoded row per task
      const tasks = await liveTaskStates(ctx.core, ctx.selection);
      const titleOf = (id: string) => tasks.find((t) => t.id === id)?.title ?? ''; // as every reader reads it (R-219); asked for one task at most
      // [CMD-26] Complete the open ones if there are any (core leaves the done ones alone); reopen only when all are done.
      if (reopensAll(tasks)) { // `liveTaskStates` refused a task gone, and the command needs a selection: never none
        const [only] = tasks;
        const label = tasks.length === 1 && only ? named('Reopened', only.title) : `Reopened ${plural(tasks.length, 'task', 'tasks')}`;
        // [UI-104] a done occurrence reopened says its series still repeats, and its date
        return void (await undoableSeries(ctx, async (tx) => ({ step: 'reopened' as const, label, reopened: await reopenTasks(tx, ctx.core, { ids: tasks.map((t) => t.id) }) }), (s) => s.label));
      }
      let done = { completed: [], subtasks: [] } as Completed; // set inside the transaction
      // [CMD-33] The toast names what happened: the task (and the open subtasks completed with it), or how many.
      // [DATA-58] What was completed is the step's: its end wrote it (E-01); a task not selected is a subtask completed with one.
      const label = (set: ChangeSet) => {
        const { asked, others } = completedBy(set, ctx.selection);
        return asked.length ? completedText(asked, others.length, titleOf) : '';
      };
      await undoable(ctx, label, async (tx) => void (done = await completeTasks(tx, ctx.core, schema, { ids: ctx.selection, subtasks: args?.subtasks })));
      if ('needsChoice' in done) {
        // [TREE-11] Core needs the choice for open subtasks: the app asks (ADR 044), and the answer runs this again.
        return ui(ctx).askCompleteSubtasks(completeSubtasksQuestion(done.needsChoice));
      }
    },
  });

  add({
    id: 'task.moveTo',
    lingers: (args) => !(typeof args === 'object' && args !== null && 'view' in args), // a move to a view leaves it, and the drop's toast says so
    title: 'Move to…',
    keys: [{ keys: 'M', when: notEditing }],
    when: hasSelection,
    // [CMD-11] A task target reparents; a view target applies its drop rules.
    run: async (ctx, target) => {
      if (!target) return ui(ctx).openPicker('move');
      if ('task' in target) return undoable(ctx, 'Move', (tx) => moveTasks(tx, ctx.core, { ids: ctx.selection, parent: target.task, drawn: ctx.drawn }));
      const [schema, view] = await Promise.all([ctx.schema(), getView(ctx.core, target.view)]);
      let moved = { viewName: view.name, results: [] } as Awaited<ReturnType<typeof moveToView>>; // set inside the transaction
      await undoable(ctx, `Move to ${view.name}`, async (tx) => void (moved = await moveToView(tx, ctx.core, schema, { ids: ctx.selection, viewId: view.id, subtasks: target.subtasks })));
      // [TREE-11] A view whose rule completes them asks about their open subtasks, as completing does; the answer drops them again (ADR 131).
      if ('needsChoice' in moved) return ui(ctx).askCompleteSubtasks({ ...completeSubtasksQuestion(moved.needsChoice), again: { command: 'task.moveTo', args: { view: view.id } } });
      ctx.notify({ type: 'drop', ...moved }); // [DROP-09]
    },
  });
}

/** [CMD-07] The date keys and tags. */
export function addDateAndTagCommands(add: Add): void {
  for (const field of DATE_FIELDS) {
    const { command: id, keys } = DATE_FIELD_COMMANDS[field];
    const title = `Set ${builtinName(field).toLowerCase()}`;
    add({
      id, title, keys: [{ keys, when: notEditing }], when: hasSelection,
      lingers: true,
      run: async (ctx, args) => {
        if (args === undefined) return ui(ctx).openPicker(field);
        const time = args.time === undefined ? {} : { [DATE_GROUPS[field].time]: args.time }; // Q-N: only when sent
        // [DATA-47] A time alone: the group writer gives today's date only to the tasks without one.
        await updateSelection(ctx, title, 'date' in args ? { [field]: args.date, ...time } : time);
      },
    });
  }

  add({
    id: 'task.setTags',
    lingers: true,
    title: 'Tags',
    keys: [{ keys: '#', when: notEditing }],
    when: hasSelection,
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).openPicker('tags');
      // [CMD-34] several typed at once are added, never removed; [CMD-25] a toggle across several (`changeTags`).
      await undoable(ctx, 'Set tags', (tx) => changeTags(tx, ctx.core, { ids: ctx.selection, ...args }));
    },
  });
}

/** Notes, and deleting ([CMD-23]). */
export function addNotesAndDeleteCommands(add: Add): void {
  add({
    id: 'task.setNotes',
    lingers: true,
    title: 'Edit notes',
    palette: false,
    when: (ctx) => ctx.selection.length === 1,
    run: (ctx, { notes }) => updateSelection(ctx, 'Edit notes', { notes }),
  });

  add({
    id: 'task.delete',
    danger: true,
    lingers: false,
    title: 'Delete task',
    keys: [{ keys: 'Backspace', when: notEditing }, { keys: 'Delete', when: notEditing }],
    when: hasSelection,
    // [CMD-23] One undo step; the toast names what went.
    run: async (ctx) => {
      const schema = await ctx.schema();
      let gone = { deleted: [] as string[], subtasks: 0, repeating: 0 };
      const label = () => {
        const [top] = gone.deleted;
        const title = gone.deleted.length === 1 && top ? schema.filter.tasks?.titleOf(top) : undefined;
        const what = title === undefined ? plural(gone.deleted.length, 'task', 'tasks') : quotedTitle(title); // a title, or how many: never a word quoted as one (review F1 of bab4cd5)
        return `Deleted ${what}${gone.subtasks ? ` and ${plural(gone.subtasks, 'subtask', 'subtasks')}` : ''}`;
      };
      // [UI-104] a series deleted says it no longer repeats
      await undoableSeries(ctx, async (tx) => {
        gone = await deleteTasks(tx, ctx.core, schema, { ids: ctx.selection });
        return { step: 'deleted' as const, label: label(), deleted: gone.deleted.length, repeating: gone.repeating };
      }, (s) => s.label);
    },
  });
}

/** Pin as view, a sidebar group, and a task dragged onto another ([TREE-06]). */
export function addPinAndDragCommands(add: Add): void {
  add({
    id: 'task.pinAsView',
    lingers: false,
    title: 'Pin as view',
    when: (ctx) => ctx.selection.length === 1,
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).pickSidebarGroup();
      const schema = await ctx.schema();
      let id = '';
      await undoable(ctx, 'Pin as view', async (tx) => void (id = await pinTaskAsView(tx, ctx.core, schema, { taskId: ctx.selection[0] as string, groupId: args.groupId })));
      ctx.notify({ type: 'created', kind: 'view', id });
    },
  });
  add({
    id: 'group.create',
    title: 'New sidebar group',
    palette: false,
    // [VIEW-05] [DATA-44] B-39: Pin as view's new group is made here, then pinned into by its id
    run: async (ctx, { name }) => {
      let id = '';
      await undoable(ctx, 'New group', async (tx) => void (id = await createSidebarGroup(tx, ctx.core, { name })));
      ctx.notify({ type: 'created', kind: 'group', id });
    },
  });
  add({
    id: 'task.dropOnGroup',
    lingers: true,
    title: 'Move into a group',
    palette: false,
    // [TREE-06] ADR 212 (the owner, 2026-11-20): on a group's heading in a view sorted by fields, the value changes, not the place
    run: async (ctx, { taskIds, group }) => {
      const into = groupDropOf(await ctx.schema(), ctx.view, group);
      if (!into) return;
      let set: string[] = [];
      await undoable(ctx, () => (set.length ? groupDropText(into) : 'Move'), async (tx) => {
        set = await intoGroup(ctx.core, into, taskIds, { block: [], parent: null });
        if (set.length) await writeGroupValue(tx, ctx.core, into, set);
      });
    },
  });
  add({
    id: 'task.dropOnTask',
    lingers: true,
    title: 'Move by dragging',
    palette: false,
    run: async (ctx, { taskIds, targetId, placement, group }) => {
      // [VIEW-18] ADR 212 decision 4: dropped into a choice property's group, the tasks take its value; the toast says so
      const into = group === undefined ? undefined : groupDropOf(await ctx.schema(), ctx.view, group);
      let set: string[] = [];
      await undoable(ctx, () => (into && set.length ? groupDropText(into) : 'Move'), async (tx) => {
        set = await dropTasks(tx, ctx.core, { ids: taskIds, target: targetId, placement, view: ctx.view, drawn: ctx.drawn, into }); // [TREE-06]
      });
    },
  });
}
