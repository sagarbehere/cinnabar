// The Trash (ADR 033): deleting, listing, restoring and deleting forever.
import { describe, expect, it } from 'vitest';
import { exportData } from './export';
import { loadSchema, queryTasks, propertyByKey } from './query';
import { siblingsOf } from './ordering';
import { addTagTx } from './task-tags';
import { deleteTaskTx, listTrash } from './trash';
import { setPropertyTx } from './tasks';
import { deleteTag, renameTag } from './operations/tags';
import { changePropertyType, deleteProperty } from './operations/properties';
import { emptyTrash, purgeTask, restoreTask } from './operations/trash';
import {
  addMockProperties,
  countQueries,
  createTestCore,
  storedRows,
  type TestCore,
  writtenElsewhere,
} from './testing';
import { propertyUsage } from './properties';
import { tagUsage } from './tags';
import { TASK_ROW_TABLES } from './tables';
import { Tx, inTx } from './tx';
import { revert } from './undo-rows';

const live = async (t: TestCore) => (await queryTasks(t.ctx, await t.schema())).map((r) => r.title).sort();
/** A task's stored lifecycle column (docs/architecture.md §4 rule 6), which reads don't all show. */
const column = async (t: TestCore, id: string, c: string) => (await storedRows(t, 'task', { id }))[0]?.[c];
const del = (t: TestCore, id: string) => inTx(t.ctx, (tx) => deleteTaskTx(tx, t.ctx, id));
const trashRows = async (t: TestCore) => (await listTrash(t.ctx)).map((r) => `${r.title}+${r.subtasks}`);

/** Plan trip > (Book flights, Pack > Buy adapter), plus Other. */
async function tree(t: TestCore) {
  const plan = await t.task({ title: 'Plan trip' });
  const flights = await t.task({ title: 'Book flights', parentId: plan });
  const pack = await t.task({ title: 'Pack', parentId: plan });
  const adapter = await t.task({ title: 'Buy adapter', parentId: pack });
  const other = await t.task({ title: 'Other' });
  return { plan, flights, pack, adapter, other };
}

describe('trash', () => {
  it('[DATA-37] [TREE-13] deleting records one deleted_at for the task and its subtree', async () => {
    const t = createTestCore();
    const { plan, flights, adapter, other } = await tree(t);
    await del(t, plan);
    const at = await column(t, plan, 'deleted_at');
    expect(at).toMatch(/^2026-09-27T/);
    expect(await column(t, flights, 'deleted_at')).toBe(at);
    expect(await column(t, adapter, 'deleted_at')).toBe(at);
    expect(await column(t, other, 'deleted_at')).toBeNull();
    expect(await column(t, plan, 'purged_at')).toBeNull();
  });

  it('[UI-63] the Trash lists each deleted branch once, newest first', async () => {
    const t = createTestCore();
    const { plan, adapter, other } = await tree(t);
    await del(t, adapter); // on its own, first
    await del(t, plan); // later, with the rest of the branch
    expect(await trashRows(t)).toEqual(['Plan trip+2', 'Buy adapter+0']);
    expect(await live(t)).toEqual(['Other']);
    void other;
  });

  it('[TREE-16] restore brings back the task and the subtasks deleted with it, in their old place', async () => {
    const t = createTestCore();
    const { plan, pack, adapter } = await tree(t);
    await del(t, adapter);
    await del(t, pack);
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: pack }));
    expect(await live(t)).toEqual(['Book flights', 'Other', 'Pack', 'Plan trip']); // the adapter was deleted on its own: it stays
    expect(await column(t, pack, 'parent_id')).toBe(plan);
    expect(await column(t, pack, 'deleted_at')).toBeNull();
    expect(await trashRows(t)).toEqual(['Buy adapter+0']);
  });

  it('[TREE-16] a task whose parent is in the Trash comes back at the top level, in the Inbox', async () => {
    const t = createTestCore();
    const { plan, pack } = await tree(t);
    await del(t, pack);
    await del(t, plan);
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: pack }));
    expect(await column(t, pack, 'parent_id')).toBeNull();
    expect(await column(t, pack, 'inbox')).toBe(1);
    expect(await live(t)).toEqual(['Buy adapter', 'Other', 'Pack']);
  });

  it('[TREE-17] delete forever hides the branch everywhere, and can be undone; empty trash does all', async () => {
    const t = createTestCore();
    const { plan, flights, other } = await tree(t);
    await del(t, plan);
    await del(t, other);
    const set = await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: plan }));
    expect(await column(t, flights, 'purged_at')).toMatch(/^2026-09-27T/);
    expect(await trashRows(t)).toEqual(['Other+0']);
    await expect(inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: plan }))).rejects.toThrow(
      'That task isn’t in the Trash.',
    );
    await revert(t.ctx, set); // Undo
    expect(await trashRows(t)).toEqual(['Other+0', 'Plan trip+3']);
    await inTx(t.ctx, (tx) => emptyTrash(tx, t.ctx));
    expect(await listTrash(t.ctx)).toEqual([]);
    expect(await live(t)).toEqual([]);
  });

  it('[EXP-05] export keeps tasks in the Trash but leaves out those deleted forever, with every row of theirs: tags, values, options', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const { plan, other } = await tree(t);
    const schema = await t.schema();
    await inTx(t.ctx, async (tx) => {
      await addTagTx(tx, t.ctx, plan, 'travel');
      await setPropertyTx(tx, t.ctx, schema, plan, 'waiting_on', 'Sam');
      await setPropertyTx(tx, t.ctx, schema, plan, 'context', [
        propertyByKey(schema, 'context', { flagged: false }).options[0]!.id,
      ]);
    });
    await del(t, plan);
    await del(t, other);
    await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: plan }));
    const file = await exportData(t.ctx);
    expect(file.tables.task?.map((r) => r.title)).toEqual(['Other']);
    for (const table of TASK_ROW_TABLES) expect(file.tables[table], table).toEqual([]); // R-412: every table of a task's rows
  });
});

describe('the lifecycle set (ADR 082)', () => {
  /** A task's three lifecycle columns, as stored. */
  const set = async (t: TestCore, id: string) => {
    const [r] = await storedRows(t, 'task', { id });
    return { isDeleted: r?.isDeleted, deleted_at: r?.deleted_at, purged_at: r?.purged_at };
  };

  it('[DATA-37] every transition writes all three columns: to the Trash, back, and deleted forever (keeping its deleted_at)', async () => {
    const t = createTestCore();
    const { plan, flights } = await tree(t);
    await del(t, plan);
    const deletedAt = await column(t, plan, 'deleted_at');
    expect(await set(t, flights)).toEqual({ isDeleted: 1, deleted_at: deletedAt, purged_at: null });
    await inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: plan }));
    expect(await set(t, flights)).toEqual({ isDeleted: 0, deleted_at: null, purged_at: null });
    await del(t, plan);
    const again = await column(t, plan, 'deleted_at');
    await inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: plan }));
    expect(await set(t, flights)).toEqual({ isDeleted: 1, deleted_at: again, purged_at: expect.any(String) });
    await del(t, (await tree(t)).plan); // a second branch, for Empty trash
    const emptied = await inTx(t.ctx, (tx) => emptyTrash(tx, t.ctx));
    expect(emptied.forward.length).toBe(4);
    for (const op of emptied.forward)
      expect(op.values).toMatchObject({ isDeleted: 1, deleted_at: expect.any(String), purged_at: expect.any(String) });
  });

  it('[DATA-37] a task stored visible and purged at once reads as gone everywhere: no list, no Trash, no export, no sibling, no count', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const { plan, other } = await tree(t);
    const mixed = await t.task({ title: 'Mixed', tags: ['errand'], props: { estimate: 30 } });
    await writtenElsewhere(t, 'task', mixed, { isDeleted: 0, deleted_at: null, purged_at: '2026-09-27T09:00:00.000Z' }); // as two devices left it before ADR 082
    expect(await live(t)).not.toContain('Mixed');
    expect(await trashRows(t)).toEqual([]);
    expect(((await exportData(t.ctx)).tables.task ?? []).map((r) => r.id)).not.toContain(mixed);
    expect((await siblingsOf(new Tx(t.ctx), t.ctx, null)).map((s) => s.id).sort()).toEqual([plan, other].sort());
    expect((await loadSchema(t.ctx)).taskState?.(mixed).state).toBe('gone');
    expect((await tagUsage(t.ctx)).map((u) => u.tag)).not.toContain('errand'); // Settings → Tags (review F1)
    expect(
      (await propertyUsage(t.ctx, await t.schema(), propertyByKey(await t.schema(), 'estimate', { flagged: true }).id))
        .tasks,
    ).toBe(0);
  });
});

describe('B-86: a branch, the Trash, a tag’s or a property’s tasks written with their rows read together, not a query per task (ADR 186)', () => {
  /** The queries `op` makes on a test core holding a task with `n` subtasks, each tagged #errand with an estimate and a priority. */
  async function queriesFor(n: number, op: (t: TestCore, root: string) => Promise<unknown>) {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const optionIdOf = (schema: typeof s, key: string, label: string) =>
      propertyByKey(schema, key, { flagged: true }).options.find((o) => o.label === label)!.id;
    const root = await t.task({ title: 'Plan trip' });
    for (let i = 0; i < n; i++) {
      const sub = await t.task({ title: `Step ${i}`, parentId: root });
      await inTx(t.ctx, async (tx) => {
        await addTagTx(tx, t.ctx, sub, 'errand');
        await setPropertyTx(tx, t.ctx, s, sub, 'estimate', 30);
        await setPropertyTx(tx, t.ctx, s, sub, 'priority', optionIdOf(s, 'priority', 'P1'));
      });
    }
    return countQueries(t, () => op(t, root));
  }
  const trashedFirst = async (t: TestCore, root: string) => {
    await del(t, root);
  };
  const changeType = async (t: TestCore, key: string, type: 'text' | 'select' | 'multi_select') => {
    const s = await t.schema();
    return inTx(
      t.ctx,
      async (tx) =>
        void (await changePropertyType(tx, t.ctx, s, {
          id: propertyByKey(s, key, { flagged: true }).id,
          type,
          convert: true,
        })),
    );
  };
  const cases: [string, (t: TestCore, root: string) => Promise<unknown>][] = [
    ['[TREE-13] Delete', (t, root) => del(t, root)],
    [
      '[TREE-16] Restore',
      async (t, root) => {
        await trashedFirst(t, root);
        return inTx(t.ctx, (tx) => restoreTask(tx, t.ctx, { id: root }));
      },
    ],
    [
      '[TREE-17] Delete forever',
      async (t, root) => {
        await trashedFirst(t, root);
        return inTx(t.ctx, (tx) => purgeTask(tx, t.ctx, { id: root }));
      },
    ],
    [
      '[TREE-17] Empty trash',
      async (t, root) => {
        await trashedFirst(t, root);
        return inTx(t.ctx, (tx) => emptyTrash(tx, t.ctx));
      },
    ],
    ['[UI-65] Delete a tag', (t) => inTx(t.ctx, (tx) => deleteTag(tx, t.ctx, { tag: 'errand' }))],
    [
      '[UI-65] Rename a tag',
      (t) => inTx(t.ctx, async (tx) => void (await renameTag(tx, t.ctx, { from: 'errand', to: 'chore' }))),
    ],
    [
      '[PROP-12] Delete a property',
      async (t) => {
        const s = await t.schema();
        return inTx(t.ctx, (tx) =>
          deleteProperty(tx, t.ctx, s, { id: propertyByKey(s, 'estimate', { flagged: true }).id }),
        );
      },
    ],
    ['[PROP-09] B-88: a type change that converts', (t) => changeType(t, 'estimate', 'text')],
    [
      '[PROP-08] [DATA-40] B-88: a select becoming a multi-select, its values as rows',
      (t) => changeType(t, 'priority', 'multi_select'),
    ],
    [
      '[PROP-08] [DATA-40] B-88: a multi-select becoming a select again',
      async (t) => {
        await changeType(t, 'priority', 'multi_select');
        return changeType(t, 'priority', 'select');
      },
    ],
  ];
  it('[PROP-08] [DATA-40] R-349: a select becoming a multi-select leaves each task its option as a live row, read ahead as written', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const p1 = propertyByKey(s, 'priority', { flagged: true }).options.find((o) => o.label === 'P1')!.id;
    const ids = [await t.task({ title: 'a' }), await t.task({ title: 'b' })];
    for (const id of ids) await inTx(t.ctx, (tx) => setPropertyTx(tx, t.ctx, s, id, 'priority', p1));
    await changeType(t, 'priority', 'multi_select');
    const live = (await storedRows(t, 'task_option')).filter((r) => !r.isDeleted).map((r) => [r.task_id, r.option_id]);
    expect(live.sort()).toEqual(ids.map((id) => [id, p1]).sort());
    expect(
      (await storedRows(t, 'task_prop')).filter((r) => ids.includes(r.task_id as string) && r.value !== null),
    ).toEqual([]); // the value moved to its rows
  });

  for (const [name, op] of cases) {
    it(`${name}: 3 tasks or 200, the same queries (each row was read alone: 117 to 405 queries at 10,000 tasks)`, async () => {
      expect(await queriesFor(200, op)).toBe(await queriesFor(3, op)); // within one IN_CHUNK (500) of rows read
    });
  }
});
