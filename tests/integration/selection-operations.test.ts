// R-317: every core operation that reads a selection (`ids`) is run on one that holds a task and one of its subtasks,
// with an open subtask not selected, and must neither throw nor write a row twice (ADR 157 refuses that write). The list
// is the operations' own: a new operation whose source names `ids` fails here until it has a case or a reason.
import { globSync } from 'node:fs';
import { join } from 'node:path';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { describe, expect, it } from 'vitest';
import { isTestCode, REPO_ROOT } from '../../scripts/lib/paths';
import type { CoreContext } from '../../packages/core/src/context';
import { builtinViewId } from '../../packages/core/src/ids';
import { propertyByKey } from '../../packages/core/src/query';
import { inTx, type Tx } from '../../packages/core/src/tx';
import { addMockProperties, createTestCore, repeatStored, runOp, type TestCore } from '../../packages/core/src/testing';
import { removeRepeat, setRepeat, skipOccurrence } from '../../packages/core/src/operations/repeats';
import { seedNewAccount } from '../../packages/core/src/views';
import { pinTaskAsView } from '../../packages/core/src/operations/views';
import { changeOption, changeTags, setPropertyValue } from '../../packages/core/src/operations/task-lists';
import { completeTasks, deleteTasks, dropTasks, indentTasks, moveTasks, moveToView, outdentTasks, reopenTasks, updateTasks } from '../../packages/core/src/operations/tasks';

/** A selection of a parent and one subtask; the parent has another open subtask, the subtask one of its own. */
interface Branch { t: TestCore; parent: string; chosen: string; ids: string[] }

/** An operation that takes no schema, run in one step as a command runs it. */
const step = <I>(t: TestCore, op: (tx: Tx, ctx: CoreContext, input: I) => Promise<unknown>, input: I) => inTx(t.ctx, async (tx) => void (await op(tx, t.ctx, input)));
const property = async (t: TestCore, key: string) => propertyByKey(await t.schema(), key, { flagged: false });

/** Each operation that takes a selection, run on it in every form it offers. */
const CASES: Readonly<Record<string, (b: Branch) => Promise<unknown>>> = {
  completeTasks: async ({ t, ids }) => {
    await runOp(t, completeTasks, { ids, subtasks: 'only-this' });
    await step(t, reopenTasks, { ids });
    await runOp(t, completeTasks, { ids, subtasks: 'all' });
  },
  reopenTasks: async ({ t, ids }) => {
    await runOp(t, completeTasks, { ids, subtasks: 'all' });
    await step(t, reopenTasks, { ids });
  },
  deleteTasks: ({ t, ids }) => runOp(t, deleteTasks, { ids }),
  skipOccurrence: async ({ t, ids }) => { // [DATA-61] both repeat, each from its own do date
    await inTx(t.ctx, async (tx) => updateTasks(tx, t.ctx, await t.schema(), { ids, patch: { do_date: FIXTURE_TODAY } }));
    for (const id of ids) await repeatStored(t, id, 'FREQ=DAILY');
    await step(t, skipOccurrence, { ids });
  },
  removeRepeat: async ({ t, ids }) => {
    for (const id of ids) await repeatStored(t, id, 'FREQ=DAILY');
    await step(t, removeRepeat, { ids });
  },
  setRepeat: ({ t, ids }) => runOp(t, setRepeat, { ids, phrase: 'every day' }), // [DATA-53] each on its own dates, the subtask's own
  changeTags: ({ t, ids }) => step(t, changeTags, { ids, add: ['trip'] }),
  changeOption: async ({ t, ids }) => {
    const context = await property(t, 'context');
    await runOp(t, changeOption, { ids, id: context.id, toggle: context.options[0]!.id });
  },
  setPropertyValue: async ({ t, ids }) => {
    const priority = await property(t, 'priority');
    await runOp(t, setPropertyValue, { ids, id: priority.id, value: priority.options[1]!.id });
  },
  updateTasks: async ({ t, ids }) => inTx(t.ctx, async (tx) => updateTasks(tx, t.ctx, await t.schema(), { ids, patch: { inbox: false, someday: null, props: { waiting_on: 'Sam' } } })),
  moveTasks: async ({ t, ids }) => step(t, moveTasks, { ids, parent: await t.task({ title: 'Elsewhere' }) }),
  dropTasks: async ({ t, ids }) => step(t, dropTasks, { ids, target: await t.task({ title: 'Elsewhere' }), placement: 'inside', view: undefined }),
  moveToView: async ({ t, ids }) => {
    await runOp(t, moveToView, { ids, viewId: builtinViewId(t.ctx, 'logbook'), subtasks: 'all' }); // first: once done, the Logbook changes nothing
    await step(t, reopenTasks, { ids });
    await runOp(t, moveToView, { ids, viewId: builtinViewId(t.ctx, 'logbook'), subtasks: 'only-this' });
    await runOp(t, moveToView, { ids, viewId: await runOp(t, pinTaskAsView, { taskId: await t.task({ title: 'Home' }), groupId: null }) });
  },
  indentTasks: async ({ t, ids, parent }) => {
    await t.task({ title: 'Before', position: { before: parent } });
    await step(t, indentTasks, { ids });
  },
  outdentTasks: async ({ t, ids, parent }) => {
    await step(t, moveTasks, { ids: [parent], parent: await t.task({ title: 'Elsewhere' }) }); // a level to outdent from
    await step(t, outdentTasks, { ids });
  },
};

/** Operations whose source names `ids` but take no selection of tasks, each with its reason. */
const NO_SELECTION: Readonly<Record<string, string>> = {
  updateTask: 'one task by its id; `ids` names the options or tags it reads',
  restoreTask: 'one task of the Trash; `ids` is its deleted branch, read whole',
  purgeTask: 'one task of the Trash; `ids` is its deleted branch, read whole',
  deleteTag: 'a tag; `ids` are the tasks that have it, each written once',
  renameTag: 'a tag; `ids` are the tasks that have it, each written once',
  createProperty: 'a property; `ids` are its new options',
  updateProperty: 'a property; `ids` are its options',
  createView: 'a view; `ids` name nothing selected',
  createSidebarGroup: 'a sidebar group; `ids` name nothing selected',
  restoreBuiltinViews: 'the built-in views; `ids` are theirs',
};

async function operations(): Promise<{ name: string; source: string }[]> {
  const files = globSync('packages/core/src/operations/*.ts', { cwd: REPO_ROOT }).filter((f) => !isTestCode(f)).sort();
  const out: { name: string; source: string }[] = [];
  for (const f of files) {
    const mod = (await import(join(REPO_ROOT, f))) as Record<string, unknown>;
    for (const [name, value] of Object.entries(mod)) if (typeof value === 'function' && value.constructor.name === 'AsyncFunction') out.push({ name, source: String(value) });
  }
  return out;
}

describe('operations over a selection that holds a task and its subtask (R-317)', () => {
  it('every operation that reads `ids` has a case here, or a reason it takes no selection', async () => {
    const reading = (await operations()).filter((o) => /\bids\b/.test(o.source)).map((o) => o.name).sort();
    expect(reading.length).toBeGreaterThan(5);
    expect(reading.filter((n) => !(n in CASES) && !(n in NO_SELECTION))).toEqual([]);
    expect(Object.keys(CASES).filter((n) => !reading.includes(n))).toEqual([]); // a case for an operation gone or renamed
  });

  for (const [name, run] of Object.entries(CASES)) {
    it(`[TREE-11] [TREE-13] [DROP-11] ${name}: a parent and its subtask selected, in either order, write each row once`, async () => {
      for (const order of ['parent first', 'subtask first'] as const) {
        const t = createTestCore();
        await seedNewAccount(t.ctx);
        await addMockProperties(t);
        const parent = await t.task({ title: 'Plan trip' });
        const chosen = await t.task({ title: 'Book flights', parentId: parent });
        await t.task({ title: 'Pack', parentId: parent });
        await t.task({ title: 'Compare fares', parentId: chosen });
        const ids = order === 'parent first' ? [parent, chosen] : [chosen, parent];
        await expect(run({ t, parent, chosen, ids })).resolves.not.toThrow();
      }
    });
  }
});
