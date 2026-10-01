// The default commands and keymap (docs/spec/commands.md → Default keymap, [CMD-07]).
import type { Filter } from '@cinnabar/filter';
import { CoreError } from '../context';
import {
  applyViewToTasksTx, createSidebarGroupTx, createTaskInViewTx, createViewTx, deleteViewTx, getView, isDropTarget, loadViews,
  pinTaskAsViewTx, resetViewTx, restoreBuiltinViewsTx, updateViewTx, type View, type ViewInput,
} from '../views';
import { exportData, importData } from '../export';
import { changePropertyTypeTx, deletePropertyTx, renamePropertyKeyTx, updatePropertyTx, type PropertyEdit } from '../properties';
import { setInheritedTx, setWeekStartTx } from '../settings';
import {
  completeTaskTx, createPropertyTx, createTaskTx, deleteTaskTx, emptyTrashTx, purgeTaskTx, restoreTaskTx, indentTx, inTx, moveTaskTx, openDescendantIds, outdentTx, planListDrop, reopenTaskTx, setFlagTx,
  normalizeTag, setPropertyTx, setTagsTx, tagsOf, updateTaskTx, type DropPlacement, type NewProperty, type Position,
} from '../tasks';
import { descendantIds, getTask, queryTasks, type PropertyDef } from '../query';
import { editTaskInRowTx, quickTaskFields, type QuickValues, type RowEdit } from '../quick-entry';
import { deleteTagTx, renameTagTx, tagUsage } from '../tags';
import type { Tx } from '../tx';
import { CommandRegistry, type Command, type CommandContext } from './registry';

const notEditing = (ctx: CommandContext) => !ctx.editing;
const hasSelection = (ctx: CommandContext) => ctx.selection.length > 0;
/** [CMD-09] Sibling reordering only in manually sorted views. */
const manualSort = (ctx: CommandContext) => hasSelection(ctx) && ctx.view?.sort.kind === 'manual';

/** Runs a transaction over the selection and records it as one undo step ([CMD-16]). */
async function undoable(ctx: CommandContext, label: string, fn: (tx: Tx) => Promise<void>): Promise<void> {
  const set = await inTx(ctx.core, fn);
  ctx.undo.push({ label, set });
  if (set.forward.length) ctx.notify?.({ type: 'undoable', label });
}

/** [CMD-30] An undo label (and so its toast) that names the task: New task “Buy milk”. */
const named = (what: string, title: string) => `${what} “${title}”`;

const ui = (ctx: CommandContext) => {
  if (!ctx.ui) throw new CoreError('This command needs the app’s user interface.');
  return ctx.ui;
};

function uiCommand(id: string, title: string, keys: Command['keys'], run: (ctx: CommandContext) => void | Promise<void>, when?: Command['when']): Command {
  return { id, title, ...(keys ? { keys } : {}), ...(when ? { when } : {}), run: async (ctx) => { await run(ctx); } };
}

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
  const add = <A>(c: Command<A> & ([undefined] extends [A] ? unknown : { palette: false })) => r.register(c);
  /** [CMD-31] Plain navigation keys stay out of the palette. */
  const keyOnly = (c: Command): Command => ({ ...c, palette: false });

  add(uiCommand('palette.open', 'Command palette / quick find', [{ keys: 'Mod+K' }], (ctx) => ui(ctx).openPalette()));

  // [CMD-10] In a view, the view's add rules fill in the new task.
  /** `position`: first or last among the top-level tasks ([CMD-29]); last when not given. */
  async function newTopLevel(ctx: CommandContext, title: string, position?: 'first' | 'last', values?: QuickValues) {
    const schema = await ctx.schema();
    let id = '';
    const view = ctx.view;
    // [VIEW-13] Outside a view, and [CMD-20] in a view that can't hold tasks, new tasks go to the Inbox.
    const target = view && isDropTarget(ctx.core, schema, view) ? view : undefined;
    await undoable(ctx, named('New task', title), async (tx) => {
      id = target
        ? (await createTaskInViewTx(tx, ctx.core, schema, target, { title, ...quickTaskFields(values), ...(position ? { position } : {}) })).id
        : await createTaskTx(tx, ctx.core, schema, { title, inbox: true, ...quickTaskFields(values), ...(position ? { position } : {}) });
    });
    ctx.notify?.(view && !target ? { type: 'created', id, note: `Added to Inbox: ${view.name} can’t hold new tasks` } : { type: 'created', id });
  }
  add<{ title: string; position?: 'first' | 'last'; values?: QuickValues } | undefined>({
    id: 'task.new',
    title: 'New task',
    keys: [{ keys: 'Mod+N' }],
    run: async (ctx, args) => (args?.title ? newTopLevel(ctx, args.title, args.position, args.values) : ui(ctx).promptNewTask('task')),
  });
  add<{ title: string; values?: QuickValues } | undefined>({
    id: 'task.newBelow',
    title: 'New task at this level',
    keys: [{ keys: 'N', when: notEditing }],
    // [CMD-22] Under the same parent as the one selected task, below it or where the sort puts it; otherwise like ⌘N.
    run: async (ctx, args) => {
      const one = ctx.selection.length === 1 ? (ctx.selection[0] as string) : null;
      if (!args?.title) return ui(ctx).promptNewTask(one ? 'below' : 'task');
      if (!one) return newTopLevel(ctx, args.title, undefined, args.values);
      const schema = await ctx.schema();
      const sibling = await getTask(ctx.core, schema, one);
      const input = { title: args.title, ...quickTaskFields(args.values), parentId: (sibling?.parent_id as string | null | undefined) ?? null, position: { after: one } };
      const view = ctx.view;
      let id = '';
      await undoable(ctx, named('New task', args.title), async (tx) => {
        id = view && isDropTarget(ctx.core, schema, view)
          ? (await createTaskInViewTx(tx, ctx.core, schema, view, input, { keepParent: true })).id
          : await createTaskTx(tx, ctx.core, schema, input);
      });
      ctx.notify?.({ type: 'created', id });
    },
  });
  add<{ title: string; position?: 'first' | 'last'; values?: QuickValues } | undefined>({
    id: 'task.newSubtask',
    title: 'New subtask',
    keys: [{ keys: 'Shift+N', when: notEditing }],
    when: (ctx) => ctx.selection.length === 1,
    run: async (ctx, args) => {
      if (!args?.title) return ui(ctx).promptNewTask('subtask');
      const schema = await ctx.schema();
      let id = '';
      const view = ctx.view;
      // [CMD-19] The parent's first subtask unless told otherwise ([CMD-29]).
      const input = { title: args.title, ...quickTaskFields(args.values), parentId: ctx.selection[0] as string, position: args.position ?? ('first' as const) };
      await undoable(ctx, named('New subtask', args.title), async (tx) => {
        // [CMD-19] The view's add rules apply to subtasks too, except for the parent.
        id = view && isDropTarget(ctx.core, schema, view)
          ? (await createTaskInViewTx(tx, ctx.core, schema, view, input)).id
          : await createTaskTx(tx, ctx.core, schema, input);
      });
      ctx.notify?.({ type: 'created', id });
    },
  });

  add(keyOnly(uiCommand('selection.down', 'Move selection down', [{ keys: 'ArrowDown' }, { keys: 'J', when: notEditing }], (ctx) => ui(ctx).moveSelection(1, false))));
  add(keyOnly(uiCommand('selection.up', 'Move selection up', [{ keys: 'ArrowUp' }, { keys: 'K', when: notEditing }], (ctx) => ui(ctx).moveSelection(-1, false))));
  add(keyOnly(uiCommand('selection.extendDown', 'Extend selection down', [{ keys: 'Shift+ArrowDown' }], (ctx) => ui(ctx).moveSelection(1, true))));
  add(keyOnly(uiCommand('selection.extendUp', 'Extend selection up', [{ keys: 'Shift+ArrowUp' }], (ctx) => ui(ctx).moveSelection(-1, true))));

  add<RowEdit | undefined>({
    id: 'task.rename',
    title: 'Edit in the row',
    keys: [{ keys: 'Enter', when: notEditing }],
    when: (ctx) => ctx.selection.length === 1,
    // [UI-69] Without arguments it opens the row editor; [CMD-44] with them it saves the title and fields.
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).startRename();
      const id = ctx.selection[0] as string;
      if (!args.values && !args.clear) return undoable(ctx, 'Rename', (tx) => updateTaskTx(tx, ctx.core, id, { title: args.title }));
      const schema = await ctx.schema();
      await undoable(ctx, named('Edited', args.title), (tx) => editTaskInRowTx(tx, ctx.core, schema, id, args));
    },
  });

  add(uiCommand('detail.open', 'Open detail pane', [{ keys: 'Space', when: notEditing }, { keys: 'Mod+ArrowDown' }], (ctx) => ui(ctx).openDetail(), hasSelection));
  // [CMD-24] Esc closes the innermost open thing; with nothing open it clears the selection.
  add(keyOnly(uiCommand('detail.close', 'Close, or clear the selection', [{ keys: 'Escape' }], (ctx) => ui(ctx).closeDetail())));

  add({
    id: 'task.indent',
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
      run: async (ctx) => {
        const target = ctx.selection[0] as string;
        const position = await siblingNeighbour(ctx, target, direction);
        if (!position) return;
        const task = await getTask(ctx.core, await ctx.schema(), target);
        await undoable(ctx, title, (tx) => moveTaskTx(tx, ctx.core, target, (task?.parent_id as string | null) ?? null, position));
      },
    });
  }

  add(keyOnly(uiCommand('tree.expand', 'Expand', [{ keys: 'ArrowRight', when: notEditing }], (ctx) => ui(ctx).setExpanded(true), hasSelection)));
  add(keyOnly(uiCommand('tree.collapse', 'Collapse', [{ keys: 'ArrowLeft', when: notEditing }], (ctx) => ui(ctx).setExpanded(false), hasSelection)));

  add<{ subtasks?: 'all' | 'only-this' } | undefined>({
    id: 'task.toggleComplete',
    title: 'Complete / reopen',
    keys: [{ keys: 'X', when: notEditing }, { keys: 'Mod+.' }],
    when: hasSelection,
    run: async (ctx, args) => {
      const schema = await ctx.schema();
      // [CMD-26] Complete the open ones if there are any; reopen only when all are done.
      const tasks = (await Promise.all(ctx.selection.map((id) => getTask(ctx.core, schema, id)))).filter((t) => t !== undefined);
      const anyOpen = tasks.some((t) => t.status === 'open');
      // [CMD-33] The toast names what happened: the task (and the open subtasks completed with it), or how many.
      const acted = tasks.filter((t) => (anyOpen ? t.status === 'open' : true));
      const [only] = acted;
      // [TREE-11] Open subtasks of the tasks being completed (not counting selected ones): ask first.
      const chosen = new Set(acted.map((t) => t.id));
      const below = anyOpen
        ? new Set((await Promise.all(acted.map((t) => openDescendantIds(ctx.core, t.id)))).flat().filter((id) => !chosen.has(id))).size
        : 0;
      if (below && args?.subtasks === undefined && ctx.ui) {
        return ctx.ui.askCompleteSubtasks({ title: acted.length === 1 && only ? String(only.title) : null, tasks: acted.length, subtasks: below });
      }
      let label = `${anyOpen ? 'Completed' : 'Reopened'} ${acted.length} tasks`;
      if (acted.length === 1 && only) {
        const n = (args?.subtasks ?? 'all') === 'all' ? below : 0;
        label = `${named(anyOpen ? 'Completed' : 'Reopened', String(only.title))}${n ? ` and ${n} subtask${n === 1 ? '' : 's'}` : ''}`;
      }
      await undoable(ctx, label, async (tx) => {
        for (const task of tasks) {
          if (anyOpen && task.status === 'open') await completeTaskTx(tx, ctx.core, task.id, { subtasks: args?.subtasks ?? 'all' });
          else if (!anyOpen) await reopenTaskTx(tx, ctx.core, task.id);
        }
      });
    },
  });

  add<{ task: string | null } | { view: string } | undefined>({
    id: 'task.moveTo',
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
        ctx.notify?.({ type: 'drop', viewName: view.name, results }); // [DROP-09]
      }
    },
  });

  for (const [id, title, keys, field] of [
    ['task.setDoDate', 'Set do date', 'D', 'do_date'],
    ['task.setDueDate', 'Set due date', 'Shift+D', 'due_date'],
    ['task.setDeadline', 'Set deadline', 'Shift+L', 'deadline'],
  ] as const) {
    add<{ date: string | null } | undefined>({
      id, title, keys: [{ keys, when: notEditing }], when: hasSelection,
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
        const tag = normalizeTag(args.toggle);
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
      run: async (ctx, args) => {
        const key = fixedKey ?? args?.key;
        if (args === undefined || key === undefined) return ui(ctx).openPicker('property', fixedKey);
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
    title: 'Edit notes',
    palette: false,
    when: (ctx) => ctx.selection.length === 1,
    run: (ctx, { notes }) => undoable(ctx, 'Edit notes', (tx) => updateTaskTx(tx, ctx.core, ctx.selection[0] as string, { notes: notes || null })),
  });

  add({
    id: 'task.delete',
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
      const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
      const what = tops.length === 1 ? `“${schema.filter.tasks?.titleOf(tops[0] as string) ?? 'task'}”` : plural(tops.length, 'task');
      const label = `Deleted ${what}${subtasks ? ` and ${plural(subtasks, 'subtask')}` : ''}`;
      await undoable(ctx, label, async (tx) => {
        for (const id of tops) await deleteTaskTx(tx, ctx.core, id);
      });
    },
  });
  add(uiCommand('selection.all', 'Select all', [{ keys: 'Mod+A', when: notEditing }], (ctx) => ui(ctx).selectAll()));

  add(uiCommand('view.editFilter', 'Edit view filter', [{ keys: '/', when: notEditing }], (ctx) => ui(ctx).editFilter(), (ctx) => ctx.view !== undefined));
  add(uiCommand('view.quickFilter', 'Quick filter', [{ keys: 'F', when: notEditing }], (ctx) => ui(ctx).openQuickFilter(), (ctx) => ctx.view !== undefined)); // [UI-59]
  add({
    id: 'task.markProcessed',
    title: 'Mark processed',
    keys: [{ keys: 'E', when: notEditing }],
    when: hasSelection,
    // [CMD-18] Its own inbox → no; subtasks that don't set their own follow ([DATA-31]).
    run: (ctx) => undoable(ctx, 'Mark processed', async (tx) => {
      for (const id of ctx.selection) await setFlagTx(tx, ctx.core, id, 'inbox', false);
    }),
  });
  add<{ field: 'inbox' | 'someday'; value: boolean | null }>({
    id: 'task.setFlag',
    title: 'Set Inbox or Someday',
    palette: false,
    when: hasSelection,
    // [DATA-31] The task's own value; null inherits from the parent again ([UI-44]).
    run: (ctx, { field, value }) => undoable(ctx, field === 'inbox' ? 'Inbox' : 'Someday', async (tx) => {
      for (const id of ctx.selection) await setFlagTx(tx, ctx.core, id, field, value);
    }),
  });
  add<{ filter: Filter }>({
    id: 'view.setFilter',
    title: 'Set view filter',
    palette: false,
    when: (ctx) => ctx.view !== undefined,
    run: async (ctx, { filter }) => {
      const view = ctx.view as View;
      await undoable(ctx, 'Change filter', (tx) => tx.update('view', view.id, { filter: JSON.stringify(filter) }));
    },
  });
  for (let n = 1; n <= 9; n++) {
    add(keyOnly(uiCommand(`view.jump.${n}`, `Jump to pinned view ${n}`, [{ keys: `Mod+${n}` }], (ctx) => ui(ctx).jumpToPinnedView(n))));
  }

  // ---------------------------------------------------------------- views ([VIEW-05], Phase 3)

  add(uiCommand('view.edit', 'Edit view…', undefined, (ctx) => ui(ctx).openViewEditor(ctx.view?.id ?? null), (ctx) => ctx.view !== undefined));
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
      if (created) ctx.notify?.({ type: 'created', id: created });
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
      ctx.notify?.({ type: 'created', id });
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
    return `${n} task${n === 1 ? '' : 's'}`;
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
      const label = `Renamed #${from} to #${normalizeTag(to)} · ${await taskCount(ctx, from)}`;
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

  add(uiCommand('settings.open', 'Settings…', [{ keys: 'Mod+,' }], (ctx) => ui(ctx).openSettings()));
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
  add<NewProperty>({
    id: 'property.create',
    title: 'New property',
    palette: false,
    run: async (ctx, p) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'New property', async (tx) => void (await createPropertyTx(tx, ctx.core, schema, p)));
    },
  });
  add<{ key: string; edit: PropertyEdit }>({
    id: 'property.update',
    title: 'Edit property',
    palette: false,
    run: async (ctx, { key, edit }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Edit property', (tx) => updatePropertyTx(tx, ctx.core, schema, key, edit));
    },
  });
  add<{ key: string; newKey: string }>({
    id: 'property.rename',
    title: 'Rename property key',
    palette: false,
    run: async (ctx, { key, newKey }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Rename key', (tx) => renamePropertyKeyTx(tx, ctx.core, schema, key, newKey));
    },
  });
  add<{ key: string; type: PropertyDef['type']; convert?: boolean }>({
    id: 'property.changeType',
    title: 'Change property type',
    palette: false,
    run: async (ctx, { key, type, convert }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Change type', async (tx) => void (await changePropertyTypeTx(tx, ctx.core, schema, key, type, { convert: convert ?? false })));
    },
  });
  add<{ key: string }>({
    id: 'property.delete',
    title: 'Delete property',
    palette: false,
    run: async (ctx, { key }) => {
      const schema = await ctx.schema();
      await undoable(ctx, 'Delete property', (tx) => deletePropertyTx(tx, ctx.core, schema, key));
    },
  });

  // ---------------------------------------------------------------- data

  add({
    id: 'data.export',
    title: 'Export all data (JSON)',
    run: async (ctx) => ctx.notify?.({ type: 'export', file: await exportData(ctx.core) }),
  });
  add<{ file: unknown; mode: 'empty' | 'merge' }>({
    id: 'data.import',
    title: 'Import data (JSON)',
    palette: false,
    run: async (ctx, { file, mode }) => ctx.notify?.({ type: 'imported', ...(await importData(ctx.core, file, mode)) }),
  });

  add({
    id: 'edit.undo',
    title: 'Undo',
    keys: [{ keys: 'Mod+Z' }],
    when: (ctx) => ctx.undo.canUndo,
    run: async (ctx) => void (await ctx.undo.undo(ctx.core.storage)),
  });
  add({
    id: 'edit.redo',
    title: 'Redo',
    keys: [{ keys: 'Shift+Mod+Z' }],
    when: (ctx) => ctx.undo.canRedo,
    run: async (ctx) => void (await ctx.undo.redo(ctx.core.storage)),
  });

  // ---------------------------------------------------------------- trash ([CMD-32], ADR 033)

  const trashed = (ctx: CommandContext) => ctx.trash?.selected ?? null;
  const titleOf = async (ctx: CommandContext, id: string) =>
    String((await ctx.core.storage.query<{ title: string }>({ sql: 'SELECT title FROM task WHERE id = ?', params: [id] }))[0]?.title ?? '');
  add(uiCommand('trash.open', 'Trash', undefined, (ctx) => ui(ctx).openTrash()));
  add({
    id: 'trash.restore',
    title: 'Restore',
    keys: [{ keys: 'R', when: notEditing }],
    when: (ctx) => trashed(ctx) !== null,
    run: async (ctx) => {
      const id = trashed(ctx) as string;
      await undoable(ctx, named('Restored', await titleOf(ctx, id)), (tx) => restoreTaskTx(tx, ctx.core, id)); // [TREE-16]
    },
  });
  add({
    id: 'view.restoreTask',
    title: 'Restore task',
    // [VIEW-17] The open view's task is in the Trash: put it back.
    when: (ctx) => ctx.branch?.state === 'trash',
    run: async (ctx) => {
      const { id, title } = ctx.branch as { id: string; title: string };
      await undoable(ctx, named('Restored', title), (tx) => restoreTaskTx(tx, ctx.core, id)); // [TREE-16]
    },
  });
  add({
    id: 'trash.purge',
    title: 'Delete forever',
    keys: [{ keys: 'Backspace', when: notEditing }, { keys: 'Delete', when: notEditing }],
    when: (ctx) => trashed(ctx) !== null,
    run: async (ctx) => {
      const id = trashed(ctx) as string;
      await undoable(ctx, `${named('Deleted', await titleOf(ctx, id))} forever`, (tx) => purgeTaskTx(tx, ctx.core, id)); // [TREE-17]
    },
  });
  add({
    id: 'trash.empty',
    title: 'Empty trash',
    when: (ctx) => ctx.trash !== undefined,
    run: (ctx) => undoable(ctx, 'Emptied the Trash', (tx) => emptyTrashTx(tx, ctx.core)), // [TREE-17]
  });

  add(uiCommand('help.open', 'Help', undefined, (ctx) => ui(ctx).openHelp())); // [UI-60]
  add(uiCommand('help.shortcuts', 'Keyboard shortcuts', [{ keys: '?', when: notEditing }], (ctx) => ui(ctx).showShortcuts()));
  add(uiCommand('help.filterSyntax', 'Filter syntax', undefined, (ctx) => ui(ctx).showFilterSyntax(), (ctx) => ctx.view !== undefined)); // [UI-60]
  return r;
}
