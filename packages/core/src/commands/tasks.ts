// The task commands ([CMD-07]): the tree, completing, moving, dates, tags, notes, deleting, pinning and dragging;
// creating a task and editing one in its row are `task-entry.ts`. `createDefaultRegistry` adds each group where the
// palette lists it.
import { builtinName, DATE_FIELDS, DATE_GROUPS, type DateField } from '@cinnabar/filter';
import { plural } from '../plural';
import { ordersByHand } from '../sorting';
import { drawnTimedAll } from '../drawn';
import { isDropTarget } from '../into-view';
import { getView, loadViews, type View } from '../views';
import { pinTaskAsView } from '../operations/views';
import { changeTags } from '../operations/task-lists';
import {
  completeTasks,
  deleteTasks,
  dropTasks,
  indentTasks,
  moveAmongSiblings,
  moveTasks,
  moveToView,
  outdentTasks,
  reopenTasks,
  type Completed,
} from '../operations/tasks';
import { descendantsOfAll, openTaskTitles } from '../query';
import { updateSelection } from './selection-update';
import type { CommandContext } from './registry';
import { hasSelection, named, notEditing, ui, viewCommand, type Add } from './kit';
import { completedBy, completedText, completeSubtasksQuestion, reopensAll } from './task-words';
import { liveTaskStates } from '../live-tasks';
import type { ChangeSet } from '../tx';
import { undoable, undoableSeries } from './undoable';
import { quotedTitle } from '../title-text';
import { groupDropOf, intoGroup, writeGroupValue } from '../group-drop';
import { sayingStep, stepLabel } from './step-words';
import { dropChangedText } from './toasts';
import { toastWordsFor } from './toast-words';

/** "Move to…" targets: any task (reparent) or a view that can take drops ([CMD-11], [DROP-07]). */
export async function moveToTargets(
  ctx: CommandContext,
): Promise<{ tasks: { id: string; title: string }[]; views: View[] }> {
  const schema = await ctx.schema();
  // [CMD-11] [TREE-03] Outside the selection's branches: a task can't move into its own subtree.
  const branches = new Set([...ctx.selection, ...(await descendantsOfAll(ctx.core, ctx.selection))]);
  const tasks = (await openTaskTitles(ctx.core)).filter((t) => !branches.has(t.id));
  const views = (await loadViews(ctx.core)).filter((v) => isDropTarget(ctx.core, schema, v));
  return { tasks, views };
}

/** [CMD-07] [UI-61] The command that sets each built-in date and its key: the panes' date rows run it (R-67). */
export const DATE_FIELD_COMMANDS: Readonly<
  Record<DateField, { command: 'task.setDoDate' | 'task.setDueDate' | 'task.setDeadline'; keys: string }>
> = {
  do_date: { command: 'task.setDoDate', keys: 'D' },
  due_date: { command: 'task.setDueDate', keys: 'Shift+D' },
  deadline: { command: 'task.setDeadline', keys: 'Shift+L' },
};

/** [CMD-12] [CMD-09] Indent, outdent, and moving among siblings. */
export function addStructureCommands(add: Add): void {
  add({
    id: 'task.indent',
    lingers: true,
    title: 'Indent',
    // [CMD-12] Tab only when no text field is being edited.
    keys: [{ keys: 'Mod+]' }, { keys: 'Tab', when: notEditing }],
    when: hasSelection,
    run: async (ctx) =>
      undoable(ctx, await stepLabel(ctx, ctx.selection, 'Indent'), (tx) =>
        indentTasks(tx, ctx.core, { ids: ctx.selection, drawn: ctx.drawn }),
      ), // ADR 229: "Moved under “Plan trip”", as a drag there says
  });
  add({
    id: 'task.outdent',
    lingers: true,
    title: 'Outdent',
    keys: [{ keys: 'Mod+[' }, { keys: 'Shift+Tab', when: notEditing }],
    when: hasSelection,
    run: async (ctx) =>
      undoable(ctx, await stepLabel(ctx, ctx.selection, 'Outdent'), (tx) =>
        outdentTasks(tx, ctx.core, { ids: ctx.selection, drawn: ctx.drawn }),
      ),
  });

  for (const [id, title, keys, direction] of [
    ['task.moveUp', 'Move up among siblings', 'Alt+ArrowUp', -1],
    ['task.moveDown', 'Move down among siblings', 'Alt+ArrowDown', 1],
  ] as const) {
    add(
      viewCommand({
        // [CMD-09] A view sorted by hand, one task not in its "At a set time" section ([VIEW-20]): offered only then; the operation refuses another sort itself.
        id,
        title,
        keys: [{ keys }],
        when: (ctx) =>
          ordersByHand(ctx.view) &&
          ctx.selection.length === 1 &&
          !(ctx.drawn && drawnTimedAll(ctx.drawn).has(ctx.selection[0] as string)),
        lingers: true,
        run: async (ctx) =>
          undoable(ctx, await stepLabel(ctx, ctx.selection, title), (tx) =>
            // ADR 229: "Moved", as a reorder by drag says
            moveAmongSiblings(tx, ctx.core, {
              id: ctx.selection[0] as string,
              direction,
              view: ctx.view,
              drawn: ctx.drawn,
            }),
          ),
      }),
    );
  }
}

/** [CMD-26] [CMD-11] Completing or reopening, and Move to…. */
export function addCompleteAndMoveCommands(add: Add): void {
  addToggleComplete(add);
  addMoveTo(add);
}

/** [CMD-26] X: complete the selected tasks, or reopen them when all are done. */
function addToggleComplete(add: Add): void {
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
      if (reopensAll(tasks)) {
        // `liveTaskStates` refused a task gone, and the command needs a selection: never none
        const [only] = tasks;
        const label =
          tasks.length === 1 && only
            ? named('Reopened', only.title)
            : `Reopened ${plural(tasks.length, 'task', 'tasks')}`;
        // [UI-104] a done occurrence reopened says its series still repeats, and its date
        return void (await undoableSeries(
          ctx,
          async (tx) => ({
            step: 'reopened' as const,
            label,
            reopened: await reopenTasks(tx, ctx.core, { ids: tasks.map((t) => t.id) }),
          }),
          (s) => s.label,
        ));
      }
      let done = { completed: [], subtasks: [] } as Completed; // set inside the transaction
      // [CMD-33] The toast names what happened: the task (and the open subtasks completed with it), or how many.
      // [DATA-58] What was completed is the step's: its end wrote it (E-01); a task not selected is a subtask completed with one.
      const label = (set: ChangeSet) => {
        const { asked, others } = completedBy(set, ctx.selection);
        return asked.length ? completedText(asked, others.length, titleOf) : '';
      };
      await undoable(
        ctx,
        label,
        async (tx) =>
          void (done = await completeTasks(tx, ctx.core, schema, { ids: ctx.selection, subtasks: args?.subtasks })),
      );
      if ('needsChoice' in done) {
        // [TREE-11] Core needs the choice for open subtasks: the app asks (ADR 044), and the answer runs this again.
        return ui(ctx).askCompleteSubtasks(completeSubtasksQuestion(done.needsChoice));
      }
    },
  });
}

/** [CMD-11] M: move the selected tasks under a task, or into a view by its rules. */
function addMoveTo(add: Add): void {
  add({
    id: 'task.moveTo',
    lingers: (args) => !(typeof args === 'object' && args !== null && 'view' in args), // a move to a view leaves it, and the drop's toast says so
    title: 'Move to…',
    keys: [{ keys: 'M', when: notEditing }],
    when: hasSelection,
    // [CMD-11] A task target reparents; a view target applies its drop rules.
    run: async (ctx, target) => {
      if (!target) return ui(ctx).openPicker('move');
      if ('task' in target)
        return undoable(ctx, await stepLabel(ctx, ctx.selection, 'Moved'), (tx) =>
          moveTasks(tx, ctx.core, { ids: ctx.selection, parent: target.task, drawn: ctx.drawn }),
        ); // ADR 229: as a drag under that task says
      const [schema, view] = await Promise.all([ctx.schema(), getView(ctx.core, target.view)]);
      let moved = { viewName: view.name, results: [] } as Awaited<ReturnType<typeof moveToView>>; // set inside the transaction
      await undoable(
        ctx,
        // ADR 229: its toast's words, so its undo says the same; what its plan changed when these words can't say it
        await stepLabel(ctx, ctx.selection, (words) =>
          // `moved` may be a question (a view that completes tasks asks first), which names no change
          'results' in moved ? (dropChangedText(moved, words) ?? `Move to ${view.name}`) : `Move to ${view.name}`,
        ),
        async (tx) =>
          void (moved = await moveToView(tx, ctx.core, schema, {
            ids: ctx.selection,
            viewId: view.id,
            subtasks: target.subtasks,
          })),
      );
      // [TREE-11] A view whose rule completes them asks about their open subtasks, as completing does; the answer drops them again (ADR 131).
      if ('needsChoice' in moved)
        return ui(ctx).askCompleteSubtasks({
          ...completeSubtasksQuestion(moved.needsChoice),
          again: { command: 'task.moveTo', args: { view: view.id } },
        });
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
      id,
      title,
      keys: [{ keys, when: notEditing }],
      when: hasSelection,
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
      await undoable(ctx, await stepLabel(ctx, ctx.selection, 'Set tags'), (tx) =>
        changeTags(tx, ctx.core, { ids: ctx.selection, ...args }),
      ); // ADR 229: "+#work", "−#home"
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
    keys: [
      { keys: 'Backspace', when: notEditing },
      { keys: 'Delete', when: notEditing },
    ],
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
      await undoableSeries(
        ctx,
        async (tx) => {
          gone = await deleteTasks(tx, ctx.core, schema, { ids: ctx.selection });
          return { step: 'deleted' as const, label: label(), deleted: gone.deleted.length, repeating: gone.repeating };
        },
        (s) => s.label,
      );
    },
  });
}

/** Pin as view, a sidebar group, and a task dragged onto another ([TREE-06]). */
export function addPinAndDragCommands(add: Add): void {
  addPinCommands(add);
  addDragCommands(add);
}

/** Pin as view (the group it can make first is `group.create`, in `groups.ts`). */
function addPinCommands(add: Add): void {
  add({
    id: 'task.pinAsView',
    lingers: false,
    title: 'Pin as view',
    when: (ctx) => ctx.selection.length === 1,
    run: async (ctx, args) => {
      if (args === undefined) return ui(ctx).pickSidebarGroup('pin');
      const schema = await ctx.schema();
      let id = '';
      await undoable(
        ctx,
        'Pin as view',
        async (tx) =>
          void (id = await pinTaskAsView(tx, ctx.core, schema, {
            taskId: ctx.selection[0] as string,
            groupId: args.groupId,
          })),
      );
      ctx.notify({ type: 'created', kind: 'view', id });
    },
  });
}

/** [TREE-06] A task dragged onto a group's heading, or onto another task. */
function addDragCommands(add: Add): void {
  add({
    id: 'task.dropOnGroup',
    lingers: true,
    title: 'Move into a group',
    palette: false,
    // [TREE-06] ADR 212 (the owner, 2026-11-20): on a group's heading in a view sorted by fields, the value changes, not the place
    run: async (ctx, { taskIds, group }) => {
      const into = groupDropOf(await ctx.schema(), ctx.view, group);
      if (!into) return;
      const heading =
        into.value === null
          ? 'No value'
          : (toastWordsFor(ctx.core.clock, into.schema).valueText(into.property.key, into.value) ?? into.value);
      await sayingStep(
        ctx,
        taskIds,
        { fallback: 'Moved', unchanged: `Already in ${heading}: nothing changed.`, held: into.property.key },
        async (tx) => {
          const set = await intoGroup(ctx.core, into, taskIds, { block: [], parent: null });
          if (set.length) await writeGroupValue(tx, ctx.core, into, set);
        },
      ); // ADR 229 decisions 1 and 4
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
      // ADR 229: the value, then the place ("Priority → P2 · moved under “Todo app”"), "Moved" for a reorder alone
      await sayingStep(
        ctx,
        taskIds,
        { fallback: 'Moved', unchanged: 'Already there: nothing changed.', held: into?.property.key },
        async (tx) => {
          await dropTasks(tx, ctx.core, {
            ids: taskIds,
            target: targetId,
            placement,
            view: ctx.view,
            drawn: ctx.drawn,
            into,
          });
        },
      ); // [TREE-06]
    },
  });
}
