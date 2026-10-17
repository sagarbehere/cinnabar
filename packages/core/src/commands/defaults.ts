// The default commands and keymap (docs/spec/commands.md → Default keymap, [CMD-07]).
import { builtinName, DATE_FIELDS, type DateField, type FlagField } from '@cinnabar/filter';
import { plural } from '../plural';
import { isManualSort } from '../sorting';
import { getView, isDropTarget, loadViews, type View } from '../views';
import { createSidebarGroup, pinTaskAsView } from '../operations/views';
import { exportData } from '../export';
import {
  changeOption, changeTags, completeTasks, createTask, deleteTasks, dropTasks, editTaskInRow, indentTasks, moveAmongSiblings, moveTasks, moveToView, outdentTasks,
  reopenTasks, updateTask,
  type Completed, type CreateTask, type CreatedTask, type SubtaskChoice, type TaskUpdate,
} from '../operations/tasks';
import type { DropPlacement } from '../tasks';
import { getTask, queryTasks } from '../query';
import { propertyForP, type LoadedProperties } from '../property-for-p';
import { quickTaskFields, type QuickValues } from '../quick-entry';
import type { RowEdit } from '../row-edit';
import { runImport } from './import';
import { CommandRegistry, type Command, type CommandContext, type RunContext } from './registry';
import { addHistoryCommands } from './history';
import { goes, hasList, hasSelection, named, notEditing, onlyWhen, stays, ui, uiCommand, type Add } from './kit';
import { addPropertyCommands } from './properties';
import { addSettingsCommands } from './settings';
import { addTagCommands } from './tags';
import { completeSubtasksQuestion } from './task-words';
import { addTrashAndHelp } from './trash';
import { addViewCommands } from './views';
import { undoable } from './undoable';

/** The same change to every selected task, as one undo step (`updateTask`, ADR 077). */
const update = (ctx: RunContext, label: string, patch: TaskUpdate) => undoable(ctx, label, async (tx) => {
  const schema = await ctx.schema();
  for (const id of ctx.selection) await updateTask(tx, ctx.core, schema, { id, patch });
});

/** [CMD-09] Sibling reordering only in manually sorted views. */
const manualSort = (ctx: CommandContext) => hasSelection(ctx) && ctx.view !== undefined && isManualSort(ctx.view);
/** [CMD-07] `P` is offered only while a property is there for it, sets that one, and is named after it (ADR 108). */
const hasPProperty = (loaded: LoadedProperties) => propertyForP(loaded) !== undefined;
const keyForP = (ctx: CommandContext) => propertyForP(ctx.loaded)?.key;
const titleForP = (loaded: LoadedProperties) => propertyForP(loaded)?.name ?? 'Set the property P sets';
/** `.` sets the property its args name (a pane's field), or asks which. */
const keyFromArgs = (_ctx: CommandContext, args?: { key?: string }) => args?.key;

/**
 * [CMD-44] Saves the row editor's edit of one task: the title alone as a rename; otherwise the fields, and
 * the title only when the person changed it (ADR 126). The undo step is named for the task's title.
 */
async function saveRowEdit(ctx: RunContext, id: string, edit: RowEdit): Promise<void> {
  if (!edit.values && !edit.clear) return edit.title === undefined ? undefined : update(ctx, 'Rename', { title: edit.title });
  const schema = await ctx.schema();
  const title = edit.title ?? String((await getTask(ctx.core, schema, id))?.title ?? '');
  await undoable(ctx, named('Edited', title), (tx) => editTaskInRow(tx, ctx.core, schema, { ...edit, id }));
}

/** "Move to…" targets: any task (reparent) or a view that can take drops ([CMD-11], [DROP-07]). */
export async function moveToTargets(ctx: CommandContext): Promise<{ tasks: { id: string; title: string }[]; views: View[] }> {
  const schema = await ctx.schema();
  const selected = new Set(ctx.selection);
  const tasks = (await queryTasks(ctx.core, schema, { filter: { field: 'status', op: 'eq', value: 'open' } }))
    .filter((t) => !selected.has(t.id))
    .map((t) => ({ id: t.id, title: String(t.title) }));
  const views = (await loadViews(ctx.core)).filter((v) => isDropTarget(ctx.core, schema, v));
  return { tasks, views };
}

/** [CMD-07] [UI-61] The command that sets each built-in date and its key: the panes' date rows run it (R-67). */
export const DATE_FIELD_COMMANDS: Readonly<Record<DateField, { command: string; keys: string }>> = {
  do_date: { command: 'task.setDoDate', keys: 'D' },
  due_date: { command: 'task.setDueDate', keys: 'Shift+D' },
  deadline: { command: 'task.setDeadline', keys: 'Shift+L' },
};

export function createDefaultRegistry(): CommandRegistry {
  const r = new CommandRegistry();
  // [CMD-31] A command that can't run without arguments can't be offered in the palette.
  const add: Add = (c) => r.register(c);
  /** [CMD-31] Plain navigation keys stay out of the palette. */
  const keyOnly = (c: Command): Command => ({ ...c, palette: false });

  add(stays(uiCommand('palette.open', 'Command palette / quick find', [{ keys: 'Mod+K' }], (ctx) => ui(ctx).openPalette())));

  /** Creates a task in the open view through core's operation (ADR 077), which holds every rule about it. */
  async function newTask(ctx: RunContext, label: string, input: CreateTask) {
    const schema = await ctx.schema();
    let made: CreatedTask | undefined;
    await undoable(ctx, named(label, input.title), async (tx) => {
      made = await createTask(tx, ctx.core, schema, { ...input, viewId: ctx.view?.id });
    });
    const { id, inboxInstead } = made as CreatedTask;
    ctx.notify(inboxInstead ? { type: 'created', id, note: `Added to Inbox: ${ctx.view?.name} can’t hold new tasks` } : { type: 'created', id }); // [CMD-20]
  }
  /** `position`: first or last among the top-level tasks ([CMD-29]); last when not given. */
  const newTopLevel = (ctx: RunContext, title: string, position?: 'first' | 'last', values?: QuickValues) =>
    newTask(ctx, 'New task', { title, ...quickTaskFields(values), ...(position ? { position } : {}) });
  add<{ title: string; position?: 'first' | 'last'; values?: QuickValues } | undefined>({
    id: 'task.new',
    lingers: false,
    title: 'New task',
    keys: [{ keys: 'Mod+N' }],
    run: async (ctx, args) => (args?.title ? newTopLevel(ctx, args.title, args.position, args.values) : ui(ctx).promptNewTask('task')),
  });
  add<{ title: string; values?: QuickValues } | undefined>({
    id: 'task.newBelow',
    lingers: false,
    title: 'New task at this level',
    keys: [{ keys: 'N', when: notEditing }],
    // [CMD-22] Under the same parent as the one selected task, below it or where the sort puts it; otherwise like ⌘N.
    run: async (ctx, args) => {
      const one = ctx.selection.length === 1 ? (ctx.selection[0] as string) : null;
      if (!args?.title) return ui(ctx).promptNewTask(one ? 'below' : 'task');
      if (!one) return newTopLevel(ctx, args.title, undefined, args.values);
      const sibling = await getTask(ctx.core, await ctx.schema(), one);
      const parentId = (sibling?.parent_id as string | null | undefined) ?? null;
      return newTask(ctx, 'New task', { title: args.title, ...quickTaskFields(args.values), parentId, position: { after: one }, keepParent: true });
    },
  });
  add<{ title: string; position?: 'first' | 'last'; values?: QuickValues } | undefined>({
    id: 'task.newSubtask',
    lingers: false,
    title: 'New subtask',
    keys: [{ keys: 'Shift+N', when: notEditing }],
    when: (ctx) => ctx.selection.length === 1,
    run: async (ctx, args) => {
      if (!args?.title) return ui(ctx).promptNewTask('subtask');
      // [CMD-19] The parent's first subtask unless told otherwise ([CMD-29]).
      return newTask(ctx, 'New subtask', { title: args.title, ...quickTaskFields(args.values), parentId: ctx.selection[0] as string, position: args.position ?? 'first' });
    },
  });

  add(stays(keyOnly(onlyWhen(hasList, uiCommand('selection.down', 'Move selection down', [{ keys: 'ArrowDown' }, { keys: 'J', when: notEditing }], (ctx) => ui(ctx).moveSelection(1, false))))));
  add(stays(keyOnly(onlyWhen(hasList, uiCommand('selection.up', 'Move selection up', [{ keys: 'ArrowUp' }, { keys: 'K', when: notEditing }], (ctx) => ui(ctx).moveSelection(-1, false))))));
  add(keyOnly(uiCommand('selection.extendDown', 'Extend selection down', [{ keys: 'Shift+ArrowDown' }], (ctx) => ui(ctx).moveSelection(1, true))));
  add(keyOnly(uiCommand('selection.extendUp', 'Extend selection up', [{ keys: 'Shift+ArrowUp' }], (ctx) => ui(ctx).moveSelection(-1, true))));

  add<RowEdit | undefined>({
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

  add(onlyWhen(hasSelection, uiCommand('detail.open', 'Open detail pane', [{ keys: 'Space', when: notEditing }, { keys: 'Mod+ArrowDown' }], (ctx) => ui(ctx).openDetail())));
  // [CMD-24] Esc closes the innermost open thing; with nothing open it clears the selection.
  add(stays(keyOnly(uiCommand('detail.close', 'Close, or clear the selection', [{ keys: 'Escape' }], (ctx) => ui(ctx).closeDetail()))));
  add(onlyWhen((ctx) => ctx.pane === true, uiCommand('pane.close', 'Close side pane', undefined, (ctx) => ui(ctx).closePane()))); // [CMD-50] the panes' ×: the pane only

  add({
    id: 'task.indent',
    lingers: true,
    title: 'Indent',
    // [CMD-12] Tab only when no text field is being edited.
    keys: [{ keys: 'Mod+]' }, { keys: 'Tab', when: notEditing }],
    when: hasSelection,
    run: (ctx) => undoable(ctx, 'Indent', (tx) => indentTasks(tx, ctx.core, { ids: ctx.selection })),
  });
  add({
    id: 'task.outdent',
    lingers: true,
    title: 'Outdent',
    keys: [{ keys: 'Mod+[' }, { keys: 'Shift+Tab', when: notEditing }],
    when: hasSelection,
    run: (ctx) => undoable(ctx, 'Outdent', (tx) => outdentTasks(tx, ctx.core, { ids: ctx.selection })),
  });

  for (const [id, title, keys, direction] of [
    ['task.moveUp', 'Move up among siblings', 'Alt+ArrowUp', -1],
    ['task.moveDown', 'Move down among siblings', 'Alt+ArrowDown', 1],
  ] as const) {
    add({
      // [CMD-09] Manual sort, one task (with none it used to fail; with several it moved only the first).
      id, title, keys: [{ keys }], when: (ctx) => manualSort(ctx) && ctx.selection.length === 1,
      lingers: true,
      run: (ctx) => undoable(ctx, title, (tx) => moveAmongSiblings(tx, ctx.core, { id: ctx.selection[0] as string, direction })),
    });
  }

  add(keyOnly(onlyWhen(hasSelection, uiCommand('tree.expand', 'Expand', [{ keys: 'ArrowRight', when: notEditing }], (ctx) => ui(ctx).setExpanded(true)))));
  add(keyOnly(onlyWhen(hasSelection, uiCommand('tree.collapse', 'Collapse', [{ keys: 'ArrowLeft', when: notEditing }], (ctx) => ui(ctx).setExpanded(false)))));

  add<{ subtasks?: 'all' | 'only-this' } | undefined>({
    id: 'task.toggleComplete',
    lingers: false,
    title: 'Complete / reopen',
    keys: [{ keys: 'X', when: notEditing }, { keys: 'Mod+.' }],
    when: hasSelection,
    run: async (ctx, args) => {
      const schema = await ctx.schema();
      const tasks = (await Promise.all(ctx.selection.map((id) => getTask(ctx.core, schema, id)))).filter((t) => t !== undefined);
      const titleOf = (id: string) => String(tasks.find((t) => t.id === id)?.title);
      // [CMD-26] Complete the open ones if there are any (core leaves the done ones alone); reopen only when all are done.
      if (!tasks.some((t) => t.status === 'open')) {
        const [only] = tasks;
        const label = tasks.length === 1 && only ? named('Reopened', String(only.title)) : `Reopened ${plural(tasks.length, 'task', 'tasks')}`;
        return undoable(ctx, label, (tx) => reopenTasks(tx, ctx.core, { ids: tasks.map((t) => t.id) }));
      }
      let done = { completed: [], subtasks: [] } as Completed; // set inside the transaction
      // [CMD-33] The toast names what happened: the task (and the open subtasks completed with it), or how many.
      const label = () => {
        if (!('completed' in done)) return '';
        const [only] = done.completed;
        if (done.completed.length !== 1 || only === undefined) return `Completed ${plural(done.completed.length, 'task', 'tasks')}`;
        return `${named('Completed', titleOf(only))}${done.subtasks.length ? ` and ${plural(done.subtasks.length, 'subtask', 'subtasks')}` : ''}`;
      };
      await undoable(ctx, label, async (tx) => void (done = await completeTasks(tx, ctx.core, schema, { ids: ctx.selection, subtasks: args?.subtasks })));
      if ('needsChoice' in done) {
        // [TREE-11] Core needs the choice for open subtasks: the app asks (ADR 044), and the answer runs this again.
        return ui(ctx).askCompleteSubtasks(completeSubtasksQuestion(done.needsChoice));
      }
    },
  });

  add<{ task: string | null } | { view: string; subtasks?: SubtaskChoice } | undefined>({
    id: 'task.moveTo',
    lingers: (args) => !(typeof args === 'object' && args !== null && 'view' in args), // a move to a view leaves it, and the drop's toast says so
    title: 'Move to…',
    keys: [{ keys: 'M', when: notEditing }],
    when: hasSelection,
    // [CMD-11] A task target reparents; a view target applies its drop rules.
    run: async (ctx, target) => {
      if (!target) return ui(ctx).openPicker('move');
      if ('task' in target) return undoable(ctx, 'Move', (tx) => moveTasks(tx, ctx.core, { ids: ctx.selection, parent: target.task }));
      const [schema, view] = await Promise.all([ctx.schema(), getView(ctx.core, target.view)]);
      let moved = { viewName: view.name, results: [] } as Awaited<ReturnType<typeof moveToView>>; // set inside the transaction
      await undoable(ctx, `Move to ${view.name}`, async (tx) => void (moved = await moveToView(tx, ctx.core, schema, { ids: ctx.selection, viewId: view.id, subtasks: target.subtasks })));
      // [TREE-11] A view whose rule completes them asks about their open subtasks, as completing does; the answer drops them again (ADR 131).
      if ('needsChoice' in moved) return ui(ctx).askCompleteSubtasks({ ...completeSubtasksQuestion(moved.needsChoice), again: { command: 'task.moveTo', args: { view: view.id } } });
      ctx.notify({ type: 'drop', ...moved }); // [DROP-09]
    },
  });

  for (const field of DATE_FIELDS) {
    const { command: id, keys } = DATE_FIELD_COMMANDS[field];
    const title = `Set ${builtinName(field).toLowerCase()}`;
    add<{ date: string | null } | undefined>({
      id, title, keys: [{ keys, when: notEditing }], when: hasSelection,
      lingers: true,
      run: async (ctx, args) => {
        if (args === undefined) return ui(ctx).openPicker(field);
        await update(ctx, title, { [field]: args.date });
      },
    });
  }

  add<{ tags: readonly string[] } | { toggle: string } | { add: readonly string[] } | undefined>({
    id: 'task.setTags',
    lingers: true,
    title: 'Tags',
    keys: [{ keys: '#', when: notEditing }],
    when: hasSelection,
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).openPicker('tags');
      // [CMD-34] several typed at once are added, never removed; [CMD-25] a toggle across several (`changeTags`).
      const change = 'tags' in args ? { set: args.tags } : args;
      await undoable(ctx, 'Set tags', (tx) => changeTags(tx, ctx.core, { ids: ctx.selection, ...change }));
    },
  });

  for (const [id, title, keys, needs, keyOf] of [
    ['task.setPriority', titleForP, 'P', hasPProperty, keyForP],
    ['task.setProperty', 'Set property…', '.', undefined, keyFromArgs],
  ] as const) {
    add<{ key?: string; value: unknown } | { key?: string; toggle: string } | undefined>({
      id, title, keys: [{ keys, when: notEditing }], when: hasSelection, ...(needs ? { needs } : {}),
      lingers: true,
      run: async (ctx, args) => {
        const key = keyOf(ctx, args);
        // Without a value, the picker: of the property's values when the key is known (a pane's field), else of properties.
        if (args === undefined || key === undefined || !('value' in args || 'toggle' in args)) return ui(ctx).openPicker('property', key);
        const schema = await ctx.schema();
        // [CMD-25] A multi-select option: added to all, or removed from all when every one has it.
        if ('toggle' in args) return undoable(ctx, `Set ${key}`, (tx) => changeOption(tx, ctx.core, schema, { ids: ctx.selection, key, toggle: args.toggle }));
        await update(ctx, `Set ${key}`, { props: { [key]: args.value } });
      },
    });
  }

  add<{ notes: string }>({
    id: 'task.setNotes',
    lingers: true,
    title: 'Edit notes',
    palette: false,
    when: (ctx) => ctx.selection.length === 1,
    run: (ctx, { notes }) => update(ctx, 'Edit notes', { notes }),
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
      let gone = { deleted: [] as string[], subtasks: 0 };
      const label = () => {
        const [top] = gone.deleted;
        const what = gone.deleted.length === 1 && top ? `“${schema.filter.tasks?.titleOf(top) ?? 'task'}”` : plural(gone.deleted.length, 'task', 'tasks');
        return `Deleted ${what}${gone.subtasks ? ` and ${plural(gone.subtasks, 'subtask', 'subtasks')}` : ''}`;
      };
      await undoable(ctx, label, async (tx) => void (gone = await deleteTasks(tx, ctx.core, schema, { ids: ctx.selection })));
    },
  });
  add(uiCommand('selection.all', 'Select all', [{ keys: 'Mod+A', when: notEditing }], (ctx) => ui(ctx).selectAll()));

  add(onlyWhen((ctx) => ctx.view !== undefined, uiCommand('view.editFilter', 'Edit view filter', [{ keys: '/', when: notEditing }], (ctx) => ui(ctx).editFilter())));
  add(onlyWhen((ctx) => ctx.view !== undefined, uiCommand('view.quickFilter', 'Quick filter', [{ keys: 'F', when: notEditing }], (ctx) => ui(ctx).openQuickFilter()))); // [UI-59]
  add({
    id: 'task.markProcessed',
    lingers: true,
    title: 'Mark processed',
    keys: [{ keys: 'E', when: notEditing }],
    when: hasSelection,
    // [CMD-18] Its own inbox → no; subtasks that don't set their own follow ([DATA-31]).
    run: (ctx) => update(ctx, 'Mark processed', { inbox: false }),
  });
  add<{ field: FlagField; value: boolean | null }>({
    id: 'task.setFlag',
    lingers: true,
    title: 'Set Inbox or Someday',
    palette: false,
    when: hasSelection,
    // [DATA-31] The task's own value; null inherits from the parent again ([UI-44]).
    run: (ctx, { field, value }) => update(ctx, builtinName(field), { [field]: value }),
  });
  for (let n = 1; n <= 9; n++) {
    add(goes(keyOnly(uiCommand(`view.jump.${n}`, `Jump to pinned view ${n}`, [{ keys: `Mod+${n}` }], (ctx) => ui(ctx).jumpToPinnedView(n)))));
  }

  // ---------------------------------------------------------------- views ([VIEW-05], Phase 3)

  addViewCommands(add); // in this place, so the palette's order stays
  add<{ groupId: string | null } | { newGroup: string } | undefined>({
    id: 'task.pinAsView',
    lingers: false,
    title: 'Pin as view',
    when: (ctx) => ctx.selection.length === 1,
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).pickSidebarGroup();
      const schema = await ctx.schema();
      let id = '';
      await undoable(ctx, 'Pin as view', async (tx) => {
        const groupId = 'newGroup' in args ? await createSidebarGroup(tx, ctx.core, { name: args.newGroup }) : args.groupId;
        id = await pinTaskAsView(tx, ctx.core, schema, { taskId: ctx.selection[0] as string, groupId });
      });
      ctx.notify({ type: 'created', id });
    },
  });
  add<{ name: string }>({
    id: 'group.create',
    title: 'New sidebar group',
    palette: false,
    run: (ctx, { name }) => undoable(ctx, 'New group', async (tx) => void (await createSidebarGroup(tx, ctx.core, { name }))),
  });
  add<{ taskIds: string[]; targetId: string; placement: DropPlacement }>({
    id: 'task.dropOnTask',
    lingers: true,
    title: 'Move by dragging',
    palette: false,
    run: (ctx, { taskIds, targetId, placement }) =>
      undoable(ctx, 'Move', (tx) => dropTasks(tx, ctx.core, { ids: taskIds, target: targetId, placement, manualSort: !ctx.view || isManualSort(ctx.view) })), // [TREE-06]
  });

  addTagCommands(add); // in this place, so the palette's order stays

  // ---------------------------------------------------------------- settings and properties

  addSettingsCommands(add);
  // ---------------------------------------------------------------- data

  add({
    id: 'data.export',
    title: 'Export all data (JSON)',
    run: async (ctx) => ctx.notify({ type: 'export', file: await exportData(ctx.core) }),
  });
  add<{ file: unknown; mode: 'empty' | 'merge' }>({
    id: 'data.import',
    title: 'Import data (JSON)',
    palette: false,
    run: runImport, // [EXP-07] one undo step (ADR 063)
  });

  addHistoryCommands(add);
  addTrashAndHelp(add);
  addPropertyCommands(add);
  return r;
}
