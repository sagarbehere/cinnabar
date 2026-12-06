// [DATA-63] ADR 216 decision 6: every core operation that can give a task a do date, add a tag, set Someday or move it onto
// a view is run on a task in the Inbox here, and must take it out (its own `inbox` no); every other operation says why it
// decides nothing. The list is the operations' own (`coreOperations`), so a new one fails here until it is classified.
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { asChanged } from '../../packages/core/src/changed';
import type { RowEdit } from '../../packages/core/src/row-edit';
import { builtinViewId } from '../../packages/core/src/ids';
import { inTx } from '../../packages/core/src/tx';
import { createTestCore, readTask, runOp, type TestCore } from '../../packages/core/src/testing';
import { seedNewAccount } from '../../packages/core/src/views';
import { changeTags } from '../../packages/core/src/operations/task-lists';
import { setRepeat } from '../../packages/core/src/operations/repeats';
import {
  createTask,
  editTaskInRow,
  moveToView,
  updateTask,
  updateTasks,
} from '../../packages/core/src/operations/tasks';
import { updateTasksIfUnchanged } from '../../packages/core/src/operations/if-unchanged';
import { coreOperations } from './core-operations';

/** Each operation that decides, run on `id`, a top-level task with its own `inbox` yes; it returns the task to check (a new one for `createTask`). */
const CASES: Readonly<Record<string, (t: TestCore, id: string) => Promise<string>>> = {
  createTask: async (t) => (await runOp(t, createTask, { title: 'Pay rent', do_date: FIXTURE_TODAY })).id,
  updateTask: async (t, id) => (await runOp(t, updateTask, { id, patch: { do_date: FIXTURE_TODAY } }), id),
  updateTasks: async (t, id) => (await runOp(t, updateTasks, { ids: [id], patch: { tags: { add: ['home'] } } }), id),
  updateTasksIfUnchanged: async (t, id) => (
    await runOp(t, updateTasksIfUnchanged, {
      ids: [id],
      set: { patch: { tags: { add: ['home'] } } },
      expected: { [id]: {} },
    }),
    id
  ),
  editTaskInRow: async (t, id) => (
    await runOp(t, editTaskInRow, { id, edit: asChanged<RowEdit>({ values: { tags: [], props: {}, someday: true } }) }),
    id
  ),
  changeTags: async (t, id) => (await inTx(t.ctx, (tx) => changeTags(tx, t.ctx, { ids: [id], add: ['home'] })), id),
  moveToView: async (t, id) => (await runOp(t, moveToView, { ids: [id], viewId: builtinViewId(t.ctx, 'anytime') }), id),
  setRepeat: async (t, id) => (await runOp(t, setRepeat, { ids: [id], phrase: 'every mon' }), id),
};

/** The operations that decide nothing about a task, each with its reason (ADR 216 decision 4, and what isn't a decision at all). */
const DECIDES_NOTHING: Readonly<Record<string, string>> = {
  importData: '[DATA-65] an import restores the file as it is ([VIEW-13])',
  skipOccurrence: '[DATA-65] a series moving forward re-dates a task already decided ([DATA-61], [DATA-17])',
  completeTasks:
    '[DATA-65] a completion moves a series forward or writes its done copy ([DATA-17], [DATA-57]), never a decision',
  reopenTasks: 'a status only',
  removeRepeat: 'a repeat removed, its dates kept',
  renameTag: '[DATA-65] a tag renamed or merged: no task is decided about (ADR 216’s amendment, point 4)',
  deleteTag: 'tags removed only',
  moveTasks: 'a move under a task, not onto a view: [TREE-15] alone',
  dropTasks: 'a drop in the list (under a task, into a group of a choice property), not onto a view: [TREE-15] alone',
  moveAmongSiblings: 'a place among siblings only',
  indentTasks: 'a move under a task: [TREE-15] alone',
  outdentTasks: 'a move under a task: [TREE-15] alone',
  deleteTasks: 'to the Trash',
  restoreTask: 'back from the Trash where it was, or into the Inbox ([TREE-16])',
  purgeTask: 'deleted forever',
  emptyTrash: 'deleted forever',
  changeOption: 'a property value, not a tag',
  setPropertyValue: 'a property value, not a tag or a date of the task’s own',
  createProperty: 'the schema only',
  renamePropertyKey: 'the schema only',
  updateProperty: 'the schema only',
  changePropertyType: 'the schema and its values',
  writeInForm: 'a building block of changePropertyType',
  deleteProperty: 'the schema and its values',
  setWeekStart: 'a setting',
  setWorkday: 'a setting',
  setTimeFormat: 'a setting',
  setMorningTime: 'a setting',
  setHomeTimeZone: 'a setting',
  setInherited: 'a setting',
  setBuiltinChip: 'a setting',
  setPProperty: 'a setting',
  createView: 'a view',
  updateView: 'a view',
  updateViewIfUnchanged: 'a view',
  deleteView: 'a view',
  setViewGrouping: 'a view',
  setViewPinned: 'a view',
  setViewIcon: 'a view',
  resetView: 'a view',
  restoreBuiltinViews: 'views',
  createSidebarGroup: 'the sidebar',
  renameSidebarGroup: 'the sidebar',
  deleteSidebarGroup: 'the sidebar',
  moveSidebarGroup: 'the sidebar',
  moveView: 'the sidebar',
  moveViewToGroup: 'the sidebar',
  pinTaskAsView: 'a view of a task',
};

let t: TestCore;
beforeEach(async () => {
  t = createTestCore();
  await seedNewAccount(t.ctx);
});

describe('every operation that decides about a task takes it out of the Inbox (ADR 216 decision 6)', () => {
  it('[DATA-63] each operation is a case here, or decides nothing, with its reason', async () => {
    const names = (await coreOperations()).map((o) => o.name);
    expect(names.length).toBeGreaterThan(30);
    expect(
      names.filter((n) => !(n in CASES) && !(n in DECIDES_NOTHING)),
      'an operation not classified: a case if it can decide, else a reason',
    ).toEqual([]);
    expect(
      [...Object.keys(CASES), ...Object.keys(DECIDES_NOTHING)].filter((n) => !names.includes(n)),
      'classified, but gone',
    ).toEqual([]);
  });

  it.each(Object.keys(CASES))(
    '[DATA-63] [DROP-05] %s takes a task in the Inbox out of it: its own inbox no',
    async (name) => {
      const id = await t.task({ title: 'Call the bank', inbox: true });
      const checked = await CASES[name]!(t, id);
      expect(await readTask(t, checked)).toMatchObject({ inbox: false, inbox__own: false });
    },
  );
});
