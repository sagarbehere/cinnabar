// [AGENT-24] [UI-72] [UI-104] An agent's step says what the app's command says for the same change (ADR 250 decisions 5
// and 14): each case runs on two cores made alike, the app's command on one (its events through `toastFor`, its label the
// undo stack's) and the core operation with `describeStep` on the other.
import { parseFilter, type PropId } from '@cinnabar/filter';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import type { CoreContext } from '../context';
import { builtinViewId, doneCopyId } from '../ids';
import { dateValue } from '../date-group';
import { parseQuickEntry } from '../quick-entry';
import { createProperty, updateProperty } from '../operations/properties';
import { completeTasks, createTask, deleteTasks, moveTasks, moveToView, reopenTasks } from '../operations/tasks';
import { skipOccurrence } from '../operations/repeats';
import { createView, deleteView, moveViewToGroup } from '../operations/views';
import { restoreTask } from '../operations/trash';
import { deleteTag, renameTag } from '../operations/tags';
import { updateTasksIfUnchanged, updateViewIfUnchanged } from '../operations/if-unchanged';
import { viewFieldsAsRead } from '../view-as-read';
import { asChanged } from '../changed';
import { tagStepCount } from './step-events';
import { AGENT_TOOLS } from '../agent/presets';
import { loadSchema, type Schema } from '../query';
import { commandContext, createTestCore, repeatStored, runOp, sidebarGroup, type TestCore } from '../testing';
import { inTx, type ChangeSet, type Tx } from '../tx';
import { getView, loadSidebarGroups, seedNewAccount, type View } from '../views';
import type { ArgsOf, CommandId } from './args';
import { createDefaultRegistry } from './defaults';
import { describeLabel, type AgentStep } from './describe-step';
import { notesDigest } from '../task-as-read';
import type { CommandContext } from './registry';
import { toastFor } from './toasts';
import { toastWordsFor } from './toast-words';

/** [AGENT-24] A step's words as the runner makes them: its label before the commit, its toast after. */
async function describeStep(core: TestCore['ctx'], schema: Schema, step: AgentStep, set: ChangeSet) {
  const { label, toast } = await describeLabel(core, schema, step, set);
  return { label, toast: await toast(set) };
}

const registry = createDefaultRegistry();

/** A fixture, made alike on each core: a plain task, a daily series due today, a parent with two open subtasks. */
async function fixture(t: TestCore) {
  await seedNewAccount(t.ctx);
  const plain = await t.task({ title: 'Call mum', tags: ['home'] });
  await t.task({ title: 'Fix the tap', tags: ['home'] });
  const daily = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
  await repeatStored(t, daily, 'FREQ=DAILY');
  const parent = await t.task({ title: 'Plan trip' });
  const sub = await t.task({ title: 'Book flights', parentId: parent });
  const pack = await t.task({ title: 'Pack', parentId: parent });
  const review = await runOp(t, createProperty, { key: 'review', name: 'Review', type: 'date' });
  const bank = await runOp(t, createView, {
    pinned: true,
    name: 'Mentions the bank',
    filter: (() => {
      const r = parseFilter('open & title contains "bank"', { properties: [] });
      if (!r.ok) throw new Error(r.error.message);
      return r.filter;
    })(),
  });
  return { plain, daily, parent, sub, pack, bank, review };
}
type Fixture = Awaited<ReturnType<typeof fixture>>;

interface Case {
  /** The app's command: its id, args and the context it runs in. */
  app: (f: Fixture, t: TestCore) => Promise<[CommandId, unknown, Partial<CommandContext>]>;
  /** The agent's step: the operation in one transaction, returning its step. */
  agent: (tx: Tx, ctx: CoreContext, schema: Schema, f: Fixture) => Promise<AgentStep>;
  /** Run before both, on each core (a step that needs a task done first). */
  before?: (t: TestCore, f: Fixture) => Promise<unknown>;
}

/** The app's words for the case: the toast `toastFor` makes of its events, and the undo history's label. */
async function appWords(c: Case) {
  const t = createTestCore();
  const f = await fixture(t);
  await c.before?.(t, f);
  const schema = await loadSchema(t.ctx);
  const { ctx } = commandContext(t);
  const [id, args, over] = await c.app(f, t);
  const events = await registry.run(id, { ...ctx, ...over }, ...([args] as ArgsOf<typeof id>));
  return { label: ctx.undo.nextUndo, toast: toastFor(events, toastWordsFor(t.ctx.clock, schema)) };
}

/** The agent's words for the case, on a core made alike. */
async function agentWords(c: Case) {
  const t = createTestCore();
  const f = await fixture(t);
  await c.before?.(t, f);
  const schema = await loadSchema(t.ctx);
  let step: AgentStep | undefined;
  const set = await inTx(t.ctx, async (tx) => void (step = await c.agent(tx, t.ctx, schema, f)));
  const words = await describeStep(t.ctx, schema, step as AgentStep, set);
  return { label: set.forward.length ? words.label : undefined, toast: words.toast };
}

const view = (t: TestCore, key: 'today' | 'logbook') => getView(t.ctx, builtinViewId(t.ctx, key));
const titlesOf = (schema: Schema, ids: readonly string[]) => ids.map((id) => schema.filter.tasks?.titleOf(id) ?? '');

/** The agent's write tools but `undo`, each with the app's command for the same change (a case named by its tool first). */
const CASES: Readonly<Record<string, Case>> = {
  'create_task in Today': {
    app: async (_, t) => ['task.new', { title: 'Call the plumber' }, { view: await view(t, 'today') }],
    agent: async (tx, ctx, schema) => {
      const v = await getView(ctx, builtinViewId(ctx, 'today'));
      const made = await createTask(tx, ctx, schema, { title: 'Call the plumber', viewId: v.id });
      return { kind: 'created', id: made.id, title: 'Call the plumber', inboxInstead: made.inboxInstead, view: v };
    },
  },
  'create_task with a repeat': {
    app: async () => [
      'task.new',
      {
        title: 'Water ferns',
        values: parseQuickEntry('every mon', { properties: [], today: FIXTURE_TODAY, weekStart: 1 }).values,
      },
      {},
    ],
    agent: async (tx, ctx, schema) => {
      const made = await createTask(tx, ctx, schema, {
        title: 'Water ferns',
        repeat: { phrase: 'every mon', time: null },
      });
      return {
        kind: 'created',
        id: made.id,
        title: 'Water ferns',
        inboxInstead: made.inboxInstead,
        repeat: made.repeat,
      };
    },
  },
  'create_task in a view that can’t hold it': {
    app: async (f, t) => ['task.new', { title: 'Call the plumber' }, { view: await getView(t.ctx, f.bank) }],
    agent: async (tx, ctx, schema, f) => {
      const v: View = await getView(ctx, f.bank);
      const made = await createTask(tx, ctx, schema, { title: 'Call the plumber', viewId: v.id });
      return { kind: 'created', id: made.id, title: 'Call the plumber', inboxInstead: made.inboxInstead, view: v };
    },
  },
  'update_task, a date': {
    app: async (f) => ['task.setDoDate', { date: '2026-10-01' }, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => {
      await updateTasksIfUnchanged(tx, ctx, schema, {
        ids: [f.plain],
        set: { patch: { do_date: '2026-10-01' } },
        expected: { [f.plain]: { do_date: null } },
      });
      return { kind: 'changed', ids: [f.plain], fields: ['do_date'], titles: titlesOf(schema, [f.plain]) };
    },
  },
  'update_task, the title': {
    app: async (f) => ['task.rename', { title: 'Call dad' }, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => {
      await updateTasksIfUnchanged(tx, ctx, schema, {
        ids: [f.plain],
        set: { patch: { title: 'Call dad' } },
        expected: { [f.plain]: { title: 'Call mum' } },
      });
      return { kind: 'changed', ids: [f.plain], fields: ['title'], titles: ['Call dad'] };
    },
  },
  'update_task, a repeat': {
    app: async (f) => ['task.setRepeat', { phrase: 'every mon' }, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => {
      const r = await updateTasksIfUnchanged(tx, ctx, schema, {
        ids: [f.plain],
        set: { repeat: 'every mon' },
        expected: { [f.plain]: { repeat: null } },
      });
      if (!r.repeat) throw new Error('no repeat');
      return { kind: 'repeat', outcome: r.repeat };
    },
  },
  'update_task, a repeat every task has already': {
    app: async (f) => ['task.setRepeat', { phrase: 'every day' }, { selection: [f.daily] }],
    agent: async (tx, ctx, schema, f) => {
      const r = await updateTasksIfUnchanged(tx, ctx, schema, {
        ids: [f.daily],
        set: { repeat: 'every day' },
        expected: { [f.daily]: { repeat: { phrase: 'every day', state: 'moves' } } },
      });
      if (!r.repeat) throw new Error('no repeat');
      return { kind: 'repeat', outcome: r.repeat };
    },
  },
  'update_task, a date property with a time': {
    app: async (f) => [
      'task.setProperty',
      { id: f.review, value: dateValue('2026-09-28', '17:00', 'UTC') },
      { selection: [f.plain] },
    ],
    agent: async (tx, ctx, schema, f) => {
      await updateTasksIfUnchanged(tx, ctx, schema, {
        ids: [f.plain],
        set: { patch: { props: { review: dateValue('2026-09-28', '17:00', 'UTC') } } },
        expected: { [f.plain]: { props: { review: null } } },
      });
      return { kind: 'changed', ids: [f.plain], fields: ['props.review'], titles: titlesOf(schema, [f.plain]) };
    },
  },
  'update_task, a repeat removed': {
    app: async (f) => ['task.removeRepeat', undefined, { selection: [f.daily] }],
    agent: async (tx, ctx, schema, f) => {
      const r = await updateTasksIfUnchanged(tx, ctx, schema, {
        ids: [f.daily],
        set: { repeat: null },
        expected: { [f.daily]: { repeat: { phrase: 'every day', state: 'moves' } } },
      });
      if (!r.repeat) throw new Error('no repeat');
      return { kind: 'repeat', outcome: r.repeat };
    },
  },
  'move_task, already there': {
    app: async (f) => ['task.dropOnTask', { taskIds: [f.pack], targetId: f.parent, placement: 'inside' }, {}],
    agent: async (tx, ctx, _, f) => {
      await moveTasks(tx, ctx, { ids: [f.pack], parent: f.parent });
      return { kind: 'moved', ids: [f.pack] };
    },
  },
  'reopen_task, a series’ done occurrence': {
    before: (t, f) => runOp(t, completeTasks, { ids: [f.daily] }),
    app: async (f, t) => ['task.toggleComplete', undefined, { selection: [doneCopyId(t.ctx, f.daily, FIXTURE_TODAY)] }],
    agent: async (tx, ctx, schema, f) => {
      const copy = doneCopyId(ctx, f.daily, FIXTURE_TODAY);
      const titles = titlesOf(schema, [copy]);
      return { kind: 'reopened', reopened: await reopenTasks(tx, ctx, { ids: [copy] }), titles };
    },
  },
  move_task: {
    app: async (f) => ['task.dropOnTask', { taskIds: [f.plain], targetId: f.parent, placement: 'inside' }, {}],
    agent: async (tx, ctx, _, f) => {
      await moveTasks(tx, ctx, { ids: [f.plain], parent: f.parent });
      return { kind: 'moved', ids: [f.plain] };
    },
  },
  'move_to_view, the Logbook completing a series': {
    app: async (f, t) => ['task.moveTo', { view: (await view(t, 'logbook')).id }, { selection: [f.daily] }],
    agent: async (tx, ctx, schema, f) => {
      const moved = await moveToView(tx, ctx, schema, { ids: [f.daily], viewId: builtinViewId(ctx, 'logbook') });
      if ('needsChoice' in moved) throw new Error('asked');
      return { kind: 'movedToView', ids: [f.daily], moved };
    },
  },
  'move_to_view, Today': {
    app: async (f, t) => ['task.moveTo', { view: (await view(t, 'today')).id }, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => {
      const moved = await moveToView(tx, ctx, schema, { ids: [f.plain], viewId: builtinViewId(ctx, 'today') });
      if ('needsChoice' in moved) throw new Error('asked');
      return { kind: 'movedToView', ids: [f.plain], moved };
    },
  },
  'complete_task, a plain task': {
    app: async (f) => ['task.toggleComplete', undefined, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => {
      await completeTasks(tx, ctx, schema, { ids: [f.plain] });
      return { kind: 'completed', ids: [f.plain] };
    },
  },
  'complete_task, a series': {
    app: async (f) => ['task.toggleComplete', undefined, { selection: [f.daily] }],
    agent: async (tx, ctx, schema, f) => {
      await completeTasks(tx, ctx, schema, { ids: [f.daily] });
      return { kind: 'completed', ids: [f.daily] };
    },
  },
  'reopen_task, a plain task': {
    before: (t, f) => runOp(t, completeTasks, { ids: [f.plain] }),
    app: async (f) => ['task.toggleComplete', undefined, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => {
      const titles = titlesOf(schema, [f.plain]);
      return { kind: 'reopened', reopened: await reopenTasks(tx, ctx, { ids: [f.plain] }), titles };
    },
  },
  skip_occurrence: {
    app: async (f) => ['task.skipOccurrence', undefined, { selection: [f.daily] }],
    agent: async (tx, ctx, _, f) => ({ kind: 'skipped', skipped: await skipOccurrence(tx, ctx, { ids: [f.daily] }) }),
  },
  'delete_task, a plain task': {
    app: async (f) => ['task.delete', undefined, { selection: [f.plain] }],
    agent: async (tx, ctx, schema, f) => ({
      kind: 'deleted',
      gone: await deleteTasks(tx, ctx, schema, { ids: [f.plain] }),
    }),
  },
  'delete_task, a series': {
    app: async (f) => ['task.delete', undefined, { selection: [f.daily] }],
    agent: async (tx, ctx, schema, f) => ({
      kind: 'deleted',
      gone: await deleteTasks(tx, ctx, schema, { ids: [f.daily] }),
    }),
  },
  'delete_task, a parent and its subtasks': {
    app: async (f) => ['task.delete', undefined, { selection: [f.parent] }],
    agent: async (tx, ctx, schema, f) => ({
      kind: 'deleted',
      gone: await deleteTasks(tx, ctx, schema, { ids: [f.parent] }),
    }),
  },
  restore_task: {
    before: (t, f) => runOp(t, deleteTasks, { ids: [f.plain] }),
    app: async (f) => [
      'trash.restore',
      undefined,
      { trash: { selected: f.plain } as NonNullable<CommandContext['trash']> },
    ],
    agent: async (tx, ctx, schema, f) => {
      await restoreTask(tx, ctx, { id: f.plain });
      return { kind: 'restored', title: schema.taskState?.(f.plain).title ?? '' };
    },
  },
  rename_tag: {
    before: async (t) =>
      runOp(t, deleteTasks, { ids: [(await t.schema()).filter.tasks?.idsByTitle('Fix the tap')[0] as string] }), // a carrier in the Trash
    app: async () => ['tag.rename', { from: 'home', to: 'house' }, {}],
    agent: async (tx, ctx) => {
      const tasks = await tagStepCount(ctx, 'home');
      await renameTag(tx, ctx, { from: 'home', to: 'house' });
      return { kind: 'renamedTag', from: 'home', to: 'house', tasks };
    },
  },
  delete_tag: {
    app: async () => ['tag.delete', { tag: 'home' }, {}],
    agent: async (tx, ctx) => {
      const tasks = await tagStepCount(ctx, 'home');
      await deleteTag(tx, ctx, { tag: 'home' });
      return { kind: 'deletedTag', tag: 'home', tasks };
    },
  },
  create_view: {
    app: async () => ['view.save', { view: { name: 'Errands', filter: { all: [] } } }, {}],
    agent: async (tx, ctx, schema) => ({
      kind: 'viewCreated',
      id: await createView(tx, ctx, schema, { name: 'Errands', filter: { all: [] }, pinned: false }),
    }),
  },
  ...Object.fromEntries(
    (
      [
        ['icon', 'view.setIcon', { icon: 'star' }, { icon: 'star' }],
        ['grouping', 'view.groupBy', { group_by: { by: 'root' } }, { group_by: { by: 'root' } }],
        ['pinning', 'view.unpin', undefined, { pinned: false }],
      ] as const
    ).map(([what, command, args, set]): [string, Case] => [
      `update_view, its ${what}`,
      {
        app: async (f, t) => [command, args, { view: await getView(t.ctx, f.bank) }],
        agent: async (tx, ctx, schema, f) => {
          const v = await getView(ctx, f.bank);
          const read = viewFieldsAsRead(v, schema) as unknown as Record<string, unknown>;
          const expected = Object.fromEntries(Object.keys(set).map((k) => [k, read[k]]));
          await updateViewIfUnchanged(tx, ctx, schema, { id: f.bank, set, expected });
          return { kind: 'viewEdited', view: v.name, set };
        },
      },
    ]),
  ),
  'update_view, two fields (the editor’s save)': {
    app: async (f) => ['view.save', { id: f.bank, view: asChanged({ name: 'Bank', icon: 'star' }) }, {}],
    agent: async (tx, ctx, schema, f) => {
      const set = { name: 'Bank', icon: 'star' };
      await updateViewIfUnchanged(tx, ctx, schema, {
        id: f.bank,
        set,
        expected: { name: 'Mentions the bank', icon: null },
      });
      return { kind: 'viewEdited', view: 'Mentions the bank', set };
    },
  },
  'update_view, its sidebar section': {
    before: (t) => sidebarGroup(t, 'Money'),
    app: async (f, t) => {
      const [money] = await loadSidebarGroups(t.ctx);
      return ['view.moveToGroup', { group: money?.id ?? null }, { view: await getView(t.ctx, f.bank) }];
    },
    agent: async (tx, ctx, _, f) => {
      const groups = await loadSidebarGroups(ctx);
      const group = groups[0]?.id ?? null;
      await moveViewToGroup(tx, ctx, { id: f.bank, group });
      return { kind: 'viewMoved', view: 'Mentions the bank', group, groups };
    },
  },
  delete_view: {
    app: async (f, t) => ['view.delete', undefined, { view: await getView(t.ctx, f.bank) }],
    agent: async (tx, ctx, _, f) => {
      await deleteView(tx, ctx, { id: f.bank });
      return { kind: 'viewDeleted' };
    },
  },
  update_property: {
    app: async (_, t) => {
      const p = (await loadSchema(t.ctx)).properties.find((x) => x.key === 'review');
      return ['property.update', { id: p?.id, edit: { name: 'Review on' } }, {}];
    },
    agent: async (tx, ctx, schema) => {
      const p = schema.properties.find((x) => x.key === 'review');
      await updateProperty(tx, ctx, schema, { id: p?.id as PropId, edit: { name: 'Review on' } });
      return { kind: 'propertyEdited' };
    },
  },
};

describe('[AGENT-24] an agent’s step says what the app says for the same change', () => {
  it('[AGENT-24] every tool whose call is a step has a case', () => {
    const named = new Set(Object.keys(CASES).map((name) => name.split(/[ ,]/)[0]));
    expect(AGENT_TOOLS.filter((t) => t.step && !named.has(t.name)).map((t) => t.name)).toEqual([]);
  });

  for (const [name, c] of Object.entries(CASES))
    it(`[AGENT-24] [UI-72] [UI-104] ${name}`, async () => {
      const [app, agent] = [await appWords(c), await agentWords(c)];
      expect(app.toast).not.toBeNull();
      expect(agent).toEqual(app);
    });
});

describe('[AGENT-24] [UI-72] the words only an agent’s step needs', () => {
  it('[AGENT-24] [UI-72] an update of several fields the change words can’t name: “Edited “X”” after it, “Edited 3 tasks”', async () => {
    const t = createTestCore();
    const f = await fixture(t);
    const schema = await loadSchema(t.ctx);
    const step = async (ids: string[], titles: string[]) => {
      const set = await inTx(t.ctx, (tx) =>
        updateTasksIfUnchanged(tx, t.ctx, schema, {
          ids,
          set: { patch: { title: 'Renamed', notes: 'New notes' } },
          expected: Object.fromEntries(
            ids.map((id) => [id, { title: schema.filter.tasks?.titleOf(id), notes: notesDigest(null) }]),
          ),
        }).then(() => undefined),
      );
      return describeStep(t.ctx, schema, { kind: 'changed', ids, fields: ['title', 'notes'], titles }, set);
    };
    expect(await step([f.plain], ['Renamed'])).toEqual({
      label: 'Edited “Renamed”',
      toast: { message: 'Edited “Renamed”', undo: true },
    });
    expect((await step([f.parent, f.sub, f.daily], ['Renamed', 'Renamed', 'Renamed'])).label).toBe('Edited 3 tasks');
  });
});
