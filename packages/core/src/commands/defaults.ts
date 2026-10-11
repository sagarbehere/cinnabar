// The default commands and keymap (docs/spec/commands.md → Default keymap, [CMD-07]).
import { builtinName, type FlagField } from '@cinnabar/filter';
import { CoreError } from '../context';
import { plural } from '../plural';
import {
  applyViewToTasksTx, createSidebarGroupTx, createViewTx, deleteViewTx, getView, isDropTarget, loadViews,
  pinTaskAsViewTx, resetViewTx, restoreBuiltinViewsTx, updateViewTx, type View, type ViewInput,
} from '../views';
import { exportData } from '../export';
import { completeTasks, createTask, reopenTasks, type Completed, type CreateTask, type CreatedTask } from '../operations/tasks';
import { setInheritedTx, setWeekStartTx } from '../settings';
import {
  deleteTaskTx, indentTx, moveTaskTx, outdentTx, planListDrop, setFlagTx,
  normalizeTagOrThrow, setPropertyTx, setTagsTx, tagsOf, updateTaskTx, type DropPlacement, type Position,
} from '../tasks';
import { descendantIds, getTask, queryTasks } from '../query';
import { quickTaskFields, type QuickValues } from '../quick-entry';
import { editTaskInRowTx, type RowEdit } from '../row-edit';
import { deleteTagTx, renameTagTx, tagUsage } from '../tags';
import { runImport } from './import';
import { CommandRegistry, type Command, type CommandContext, type RunContext } from './registry';
import { goes, hasSelection, named, notEditing, onlyWhen, stays, ui, uiCommand, type Add } from './kit';
import { addPropertyCommands } from './properties';
import { addTrashAndHelp } from './trash';
import { undoable } from './undoable';

/** [CMD-09] Sibling reordering only in manually sorted views. */
const manualSort = (ctx: CommandContext) => hasSelection(ctx) && ctx.view?.sort.kind === 'manual';

async function siblingNeighbour(ctx: CommandContext, id: string, direction: -1 | 1): Promise<Position | null> {
  const schema = await ctx.schema();
  const task = await getTask(ctx.core, schema, id);
  if (!task) return null;
  const parent = (task.parent_id as string | null) ?? null;
  const sibs = (await queryTasks(ctx.core, schema, parent ? { filter: { under: parent } } : {})).filter(
    (r) => ((r.parent_id as string | null) ?? null) === parent,
  );
  const i = sibs.findIndex((s) => s.id === id);
  const neighbour = sibs[i + direction];
  if (!neighbour) return null;
  return direction === -1 ? { before: neighbour.id } : { after: neighbour.id };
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

  add(stays(keyOnly(uiCommand('selection.down', 'Move selection down', [{ keys: 'ArrowDown' }, { keys: 'J', when: notEditing }], (ctx) => ui(ctx).moveSelection(1, false)))));
  add(stays(keyOnly(uiCommand('selection.up', 'Move selection up', [{ keys: 'ArrowUp' }, { keys: 'K', when: notEditing }], (ctx) => ui(ctx).moveSelection(-1, false)))));
  add(keyOnly(uiCommand('selection.extendDown', 'Extend selection down', [{ keys: 'Shift+ArrowDown' }], (ctx) => ui(ctx).moveSelection(1, true))));
  add(keyOnly(uiCommand('selection.extendUp', 'Extend selection up', [{ keys: 'Shift+ArrowUp' }], (ctx) => ui(ctx).moveSelection(-1, true))));

  add<RowEdit | undefined>({
    id: 'task.rename',
    lingers: true,
    title: 'Edit in the row',
    keys: [{ keys: 'Enter', when: notEditing }],
    when: (ctx) => ctx.selection.length === 1,
    // [UI-69] Without arguments it opens the row editor; [CMD-44] with them it saves the title and fields.
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).startRename();
      const id = ctx.selection[0] as string;
      if (!args.values && !args.clear) return undoable(ctx, 'Rename', (tx) => updateTaskTx(tx, ctx.core, id, { title: args.title }));
      await undoable(ctx, named('Edited', args.title), async (tx) => editTaskInRowTx(tx, ctx.core, await ctx.schema(), { ...args, id }));
    },
  });

  add(onlyWhen(hasSelection, uiCommand('detail.open', 'Open detail pane', [{ keys: 'Space', when: notEditing }, { keys: 'Mod+ArrowDown' }], (ctx) => ui(ctx).openDetail())));
  // [CMD-24] Esc closes the innermost open thing; with nothing open it clears the selection.
  add(stays(keyOnly(uiCommand('detail.close', 'Close, or clear the selection', [{ keys: 'Escape' }], (ctx) => ui(ctx).closeDetail()))));

  add({
    id: 'task.indent',
    lingers: true,
    title: 'Indent',
    // [CMD-12] Tab only when no text field is being edited.
    keys: [{ keys: 'Mod+]' }, { keys: 'Tab', when: notEditing }],
    when: hasSelection,
    run: (ctx) => undoable(ctx, 'Indent', async (tx) => {
      for (const id of ctx.selection) await indentTx(tx, ctx.core, id);
    }),
  });
  add({
    id: 'task.outdent',
    lingers: true,
    title: 'Outdent',
    keys: [{ keys: 'Mod+[' }, { keys: 'Shift+Tab', when: notEditing }],
    when: hasSelection,
    run: (ctx) => undoable(ctx, 'Outdent', async (tx) => {
      for (const id of [...ctx.selection].reverse()) await outdentTx(tx, ctx.core, id);
    }),
  });

  for (const [id, title, keys, direction] of [
    ['task.moveUp', 'Move up among siblings', 'Alt+ArrowUp', -1],
    ['task.moveDown', 'Move down among siblings', 'Alt+ArrowDown', 1],
  ] as const) {
    add({
      // [CMD-09] Manual sort, one task (with none it used to fail; with several it moved only the first).
      id, title, keys: [{ keys }], when: (ctx) => manualSort(ctx) && ctx.selection.length === 1,
      lingers: true,
      run: async (ctx) => {
        const target = ctx.selection[0] as string;
        const position = await siblingNeighbour(ctx, target, direction);
        if (!position) return;
        const task = await getTask(ctx.core, await ctx.schema(), target);
        await undoable(ctx, title, (tx) => moveTaskTx(tx, ctx.core, target, (task?.parent_id as string | null) ?? null, position));
      },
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
        const label = tasks.length === 1 && only ? named('Reopened', String(only.title)) : `Reopened ${tasks.length} tasks`;
        return undoable(ctx, label, (tx) => reopenTasks(tx, ctx.core, { ids: tasks.map((t) => t.id) }));
      }
      let done = { completed: [], subtasks: 0 } as Completed; // set inside the transaction
      // [CMD-33] The toast names what happened: the task (and the open subtasks completed with it), or how many.
      const label = () => {
        if (!('completed' in done)) return '';
        const [only] = done.completed;
        if (done.completed.length !== 1 || only === undefined) return `Completed ${done.completed.length} tasks`;
        return `${named('Completed', titleOf(only))}${done.subtasks ? ` and ${plural(done.subtasks, 'subtask', 'subtasks')}` : ''}`;
      };
      await undoable(ctx, label, async (tx) => void (done = await completeTasks(tx, ctx.core, schema, { ids: ctx.selection, subtasks: args?.subtasks })));
      if ('needsChoice' in done) {
        // [TREE-11] Core needs the choice for open subtasks: the app asks (ADR 044), and the answer runs this again.
        const { tasks: acted, openSubtasks } = done.needsChoice;
        return ui(ctx).askCompleteSubtasks({ title: acted.length === 1 ? (acted[0]?.title ?? null) : null, tasks: acted.length, subtasks: openSubtasks.length });
      }
    },
  });

  add<{ task: string | null } | { view: string } | undefined>({
    id: 'task.moveTo',
    lingers: (args) => !(typeof args === 'object' && args !== null && 'view' in args), // a move to a view leaves it, and the drop's toast says so
    title: 'Move to…',
    keys: [{ keys: 'M', when: notEditing }],
    when: hasSelection,
    // [CMD-11] A task target reparents; a view target applies its drop rules.
    run: async (ctx, target) => {
      if (!target) return ui(ctx).openPicker('move');
      const schema = await ctx.schema();
      if ('task' in target) {
        await undoable(ctx, 'Move', async (tx) => {
          for (const id of ctx.selection) await moveTaskTx(tx, ctx.core, id, target.task);
        });
      } else {
        const view = await getView(ctx.core, target.view);
        if (!isDropTarget(ctx.core, schema, view)) throw new CoreError(`Tasks can’t be moved to “${view.name}”.`);
        let results: Awaited<ReturnType<typeof applyViewToTasksTx>> = [];
        await undoable(ctx, `Move to ${view.name}`, async (tx) => {
          results = await applyViewToTasksTx(tx, ctx.core, schema, view, ctx.selection);
        });
        ctx.notify({ type: 'drop', viewName: view.name, results }); // [DROP-09]
      }
    },
  });

  for (const [id, keys, field] of [
    ['task.setDoDate', 'D', 'do_date'], ['task.setDueDate', 'Shift+D', 'due_date'], ['task.setDeadline', 'Shift+L', 'deadline'],
  ] as const) {
    const title = `Set ${builtinName(field).toLowerCase()}`;
    add<{ date: string | null } | undefined>({
      id, title, keys: [{ keys, when: notEditing }], when: hasSelection,
      lingers: true,
      run: async (ctx, args) => {
        if (args === undefined) return ui(ctx).openPicker(field);
        await undoable(ctx, title, async (tx) => {
          for (const t of ctx.selection) await updateTaskTx(tx, ctx.core, t, { [field]: args.date });
        });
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
      await undoable(ctx, 'Set tags', async (tx) => {
        if ('tags' in args) {
          for (const t of ctx.selection) await setTagsTx(tx, ctx.core, t, args.tags);
          return;
        }
        if ('add' in args) {
          // [CMD-34] Several typed at once: added to every selected task, never removed.
          for (const t of ctx.selection) await setTagsTx(tx, ctx.core, t, [...(await tagsOf(ctx.core, t)), ...args.add]);
          return;
        }
        // [CMD-25] Add the tag to all, or remove it from all when every one has it; leave the rest.
        const tag = normalizeTagOrThrow(args.toggle);
        const current = new Map<string, string[]>();
        for (const t of ctx.selection) current.set(t, await tagsOf(ctx.core, t));
        const allHave = [...current.values()].every((tags) => tags.includes(tag));
        for (const [t, tags] of current) await setTagsTx(tx, ctx.core, t, allHave ? tags.filter((x) => x !== tag) : [...tags, tag]);
      });
    },
  });

  for (const [id, title, keys, fixedKey] of [
    ['task.setPriority', 'Priority', 'P', 'priority'],
    ['task.setProperty', 'Set property…', '.', undefined],
  ] as const) {
    add<{ key?: string; value: unknown } | { key?: string; toggle: string } | undefined>({
      id, title, keys: [{ keys, when: notEditing }], when: hasSelection,
      lingers: true,
      run: async (ctx, args) => {
        const key = fixedKey ?? args?.key;
        // Without a value, the picker: of the property's values when the key is known (a pane's field), else of properties.
        if (args === undefined || key === undefined || !('value' in args || 'toggle' in args)) return ui(ctx).openPicker('property', key);
        const schema = await ctx.schema();
        if ('toggle' in args) {
          // [CMD-25] A multi-select option: add it to all, or remove it from all when every one has it.
          const rows = await queryTasks(ctx.core, schema, { ids: ctx.selection });
          const valuesOf = (r: Record<string, unknown>) => (Array.isArray(r[key]) ? (r[key] as string[]) : []);
          const allHave = rows.length > 0 && rows.every((r) => valuesOf(r).includes(args.toggle));
          await undoable(ctx, `Set ${key}`, async (tx) => {
            for (const r of rows) {
              const values = valuesOf(r);
              await setPropertyTx(tx, ctx.core, schema, r.id, key, allHave ? values.filter((v) => v !== args.toggle) : [...new Set([...values, args.toggle])]);
            }
          });
          return;
        }
        await undoable(ctx, `Set ${key}`, async (tx) => {
          for (const t of ctx.selection) await setPropertyTx(tx, ctx.core, schema, t, key, args.value);
        });
      },
    });
  }

  add<{ notes: string }>({
    id: 'task.setNotes',
    lingers: true,
    title: 'Edit notes',
    palette: false,
    when: (ctx) => ctx.selection.length === 1,
    run: (ctx, { notes }) => undoable(ctx, 'Edit notes', (tx) => updateTaskTx(tx, ctx.core, ctx.selection[0] as string, { notes: notes || null })),
  });

  add({
    id: 'task.delete',
    lingers: false,
    title: 'Delete task',
    keys: [{ keys: 'Backspace', when: notEditing }, { keys: 'Delete', when: notEditing }],
    when: hasSelection,
    // [CMD-23] One undo step; the toast names what went.
    run: async (ctx) => {
      const schema = await ctx.schema();
      const selected = new Set(ctx.selection);
      const tops: string[] = [];
      const gone = new Set<string>();
      for (const id of ctx.selection) {
        const ancestors = schema.invert.ancestorIdsOf(id) ?? [];
        if (!ancestors.some((a) => selected.has(a))) tops.push(id);
      }
      for (const id of tops) for (const d of [id, ...(await descendantIds(ctx.core, id))]) gone.add(d);
      const subtasks = gone.size - tops.length;
      const what = tops.length === 1 ? `“${schema.filter.tasks?.titleOf(tops[0] as string) ?? 'task'}”` : plural(tops.length, 'task', 'tasks');
      const label = `Deleted ${what}${subtasks ? ` and ${plural(subtasks, 'subtask', 'subtasks')}` : ''}`;
      await undoable(ctx, label, async (tx) => {
        for (const id of tops) await deleteTaskTx(tx, ctx.core, id);
      });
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
    run: (ctx) => undoable(ctx, 'Mark processed', async (tx) => {
      for (const id of ctx.selection) await setFlagTx(tx, ctx.core, id, 'inbox', false);
    }),
  });
  add<{ field: FlagField; value: boolean | null }>({
    id: 'task.setFlag',
    lingers: true,
    title: 'Set Inbox or Someday',
    palette: false,
    when: hasSelection,
    // [DATA-31] The task's own value; null inherits from the parent again ([UI-44]).
    run: (ctx, { field, value }) => undoable(ctx, builtinName(field), async (tx) => {
      for (const id of ctx.selection) await setFlagTx(tx, ctx.core, id, field, value);
    }),
  });
  for (let n = 1; n <= 9; n++) {
    add(goes(keyOnly(uiCommand(`view.jump.${n}`, `Jump to pinned view ${n}`, [{ keys: `Mod+${n}` }], (ctx) => ui(ctx).jumpToPinnedView(n)))));
  }

  // ---------------------------------------------------------------- views ([VIEW-05], Phase 3)

  add(onlyWhen((ctx) => ctx.view !== undefined, uiCommand('view.edit', 'Edit view…', undefined, (ctx) => ui(ctx).openViewEditor(ctx.view?.id ?? null))));
  add(uiCommand('view.new', 'New view…', undefined, (ctx) => ui(ctx).openViewEditor(null)));
  add<{ id?: string; view: ViewInput }>({
    id: 'view.save',
    title: 'Save view',
    palette: false,
    run: async (ctx, { id, view }) => {
      const schema = await ctx.schema();
      let created = '';
      await undoable(ctx, id ? 'Edit view' : 'New view', async (tx) => {
        if (id) await updateViewTx(tx, ctx.core, schema, id, view);
        else created = await createViewTx(tx, ctx.core, schema, view);
      });
      if (created) ctx.notify({ type: 'created', id: created });
    },
  });
  add({
    id: 'view.delete',
    title: 'Delete view',
    when: (ctx) => ctx.view !== undefined, // [VIEW-02] built-in ones too
    run: (ctx) => undoable(ctx, 'Delete view', (tx) => deleteViewTx(tx, ctx.core, (ctx.view as View).id)),
  });
  add({
    id: 'view.reset',
    title: 'Reset view to default',
    when: (ctx) => ctx.view?.is_builtin === true,
    run: (ctx) => undoable(ctx, 'Reset view', (tx) => resetViewTx(tx, ctx.core, (ctx.view as View).id)),
  });
  add({
    id: 'view.restoreBuiltins',
    title: 'Restore built-in views',
    // [VIEW-02] Brings back deleted built-in views as the app first made them.
    run: (ctx) => undoable(ctx, 'Restore built-in views', async (tx) => {
      await restoreBuiltinViewsTx(tx, ctx.core);
    }),
  });
  // [VIEW-16] Take a view out of the sidebar, or put it back.
  add({
    id: 'view.unpin',
    title: 'Unpin from sidebar',
    when: (ctx) => ctx.view !== undefined && ctx.view.pinned,
    run: (ctx) => undoable(ctx, 'Unpin view', (tx) => tx.update('view', (ctx.view as View).id, { pinned: 0 })),
  });
  add({
    id: 'view.pin',
    title: 'Pin to sidebar',
    when: (ctx) => ctx.view !== undefined && !ctx.view.pinned,
    run: (ctx) => undoable(ctx, 'Pin view', (tx) => tx.update('view', (ctx.view as View).id, { pinned: 1 })),
  });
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
        const groupId = 'newGroup' in args ? await createSidebarGroupTx(tx, ctx.core, args.newGroup) : args.groupId;
        id = await pinTaskAsViewTx(tx, ctx.core, schema, ctx.selection[0] as string, groupId);
      });
      ctx.notify({ type: 'created', id });
    },
  });
  add<{ name: string }>({
    id: 'group.create',
    title: 'New sidebar group',
    palette: false,
    run: (ctx, { name }) => undoable(ctx, 'New group', async (tx) => void (await createSidebarGroupTx(tx, ctx.core, name))),
  });
  add<{ taskIds: string[]; targetId: string; placement: DropPlacement }>({
    id: 'task.dropOnTask',
    lingers: true,
    title: 'Move by dragging',
    palette: false,
    run: async (ctx, { taskIds, targetId, placement }) => {
      const manual = ctx.view?.sort.kind !== 'fields'; // [TREE-06]
      await undoable(ctx, 'Move', async (tx) => {
        for (const id of placement === 'after' ? [...taskIds].reverse() : taskIds) {
          const plan = await planListDrop(ctx.core, id, targetId, placement, manual);
          await moveTaskTx(tx, ctx.core, id, plan.parentId, plan.position);
        }
      });
    },
  });

  // ---------------------------------------------------------------- tags (ADR 038)

  const taskCount = async (ctx: CommandContext, tag: string) => {
    const n = (await tagUsage(ctx.core)).find((u) => u.tag === tag)?.tasks ?? 0;
    return plural(n, 'task', 'tasks');
  };
  add<{ tag: string } | undefined>({
    id: 'tag.show',
    title: 'Show tag…',
    // [CMD-35] [UI-66] Its tasks: All tasks, quick-filtered to the tag.
    run: async (ctx, args) => (args === undefined ? ui(ctx).openPicker('show-tag') : ui(ctx).showTag(args.tag)),
  });
  add<{ from: string; to: string }>({
    id: 'tag.rename',
    title: 'Rename tag',
    palette: false,
    // [UI-65] On every task that has it; into an existing tag, it merges.
    run: async (ctx, { from, to }) => {
      const label = `Renamed #${from} to #${normalizeTagOrThrow(to)} · ${await taskCount(ctx, from)}`;
      await undoable(ctx, label, (tx) => renameTagTx(tx, ctx.core, from, to));
    },
  });
  add<{ tag: string }>({
    id: 'tag.delete',
    title: 'Delete tag',
    palette: false,
    run: async (ctx, { tag }) => {
      const label = `Deleted #${tag} from ${await taskCount(ctx, tag)}`; // [UI-65]
      await undoable(ctx, label, (tx) => deleteTagTx(tx, ctx.core, tag));
    },
  });

  // ---------------------------------------------------------------- settings and properties

  add(goes(uiCommand('settings.open', 'Settings…', [{ keys: 'Mod+,' }], (ctx) => ui(ctx).openSettings())));
  add<{ field: string; inherited: boolean }>({
    id: 'settings.setInherited',
    title: 'Inherited by subtasks',
    palette: false,
    // [PROP-17] Built-in fields; properties use property.update.
    run: (ctx, { field, inherited }) => undoable(ctx, 'Inherited by subtasks', (tx) => setInheritedTx(tx, ctx.core, field, inherited)),
  });
  add<{ day: number }>({
    id: 'settings.setWeekStart',
    title: 'Set week start',
    palette: false,
    run: (ctx, { day }) => undoable(ctx, 'Week start', (tx) => setWeekStartTx(tx, ctx.core, day)),
  });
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

  add({
    id: 'edit.undo',
    screen: 'stays',
    title: 'Undo',
    keys: [{ keys: 'Mod+Z' }],
    when: (ctx) => ctx.undo.canUndo,
    run: async (ctx) => void (await ctx.undo.undo(ctx.core.storage)),
  });
  add({
    id: 'edit.redo',
    screen: 'stays',
    title: 'Redo',
    keys: [{ keys: 'Shift+Mod+Z' }],
    when: (ctx) => ctx.undo.canRedo,
    run: async (ctx) => void (await ctx.undo.redo(ctx.core.storage)),
  });

  addTrashAndHelp(add);
  addPropertyCommands(add);
  return r;
}
