import { INHERITABLE_FIELDS, PROPERTY_TYPES, ROW_FIELDS, TASKS_V_COLUMNS } from '@cinnabar/filter';
import { SCHEMA, type MutationOp, type Row } from '@cinnabar/storage';
import { beforeEach, describe, expect, it } from 'vitest';
import { createProperty } from './operations/properties';
import { inTx } from './tasks';
import { queryTasks } from './query';
import { liveTasks, optionId, testCore, type TestCore } from './testing';

// The tasks_v projection (ADR 059), on rows as a sync could leave them (written directly, as other
// devices' changes arrive), read back through core's reads. Also on Evolu (`npm run test:evolu`).

let t: TestCore;
beforeEach(async () => {
  t = await testCore();
});

/** A task's id, in the storage's own format, from a readable name (its title). */
const id = (name: string) => t.storage.idFromString(`tasks-view ${name}`);
const task = (name: string, values: Row = {}): MutationOp => ({
  type: 'insert', table: 'task', values: { id: id(name), title: name, status: 'open', order_key: 'a0', parent_id: null, ...values },
});
const byTitle = async () => Object.fromEntries((await liveTasks(t)).map((r) => [r.title, r]));
const titles = async () => (await liveTasks(t)).map((r) => r.title).sort();

describe('tasks_v', () => {
  it('[DATA-04] excludes soft-deleted rows everywhere', async () => {
    await t.storage.mutate([task('a'), task('b', { parent_id: id('a') }), task('gone', { parent_id: id('a') })]);
    await t.storage.mutate([{ type: 'update', table: 'task', id: id('gone'), values: { isDeleted: 1 } }]);
    await t.storage.mutate([{ type: 'insert', table: 'task_tag', values: { task_id: id('a'), tag: 'old', isDeleted: 1 } }]);
    expect(await titles()).toEqual(['a', 'b']);
    expect((await byTitle()).a).toMatchObject({ child_count: 1, tags: [] });
  });

  it('[DATA-14] exposes every task column with spec names, plus tags as a sorted JSON array', async () => {
    await t.storage.mutate([task('a', { do_date: '2026-09-27', created_by: 'mac-studio', created_at: '2026-09-20T09:00:00.000Z' })]);
    await t.storage.mutate(['work', 'calls'].map((tag) => ({ type: 'insert', table: 'task_tag', values: { task_id: id('a'), tag } }) as MutationOp));
    const [row] = await liveTasks(t);
    for (const column of Object.keys(SCHEMA.task)) expect(row).toHaveProperty(column);
    expect(row).toMatchObject({ title: 'a', do_date: '2026-09-27', created_by: 'mac-studio', created_at: '2026-09-20T09:00:00.000Z', tags: ['calls', 'work'] }); // [DATA-35] its own column
  });

  it('[DATA-31] every inheritable field in the catalogue has its own value and its source as columns', async () => {
    await t.storage.mutate([task('a')]);
    const [row] = await liveTasks(t);
    for (const f of INHERITABLE_FIELDS) {
      expect(row).toHaveProperty(`${f}__own`);
      expect(row).toHaveProperty(`${f}__from`);
    }
  });

  it('[DATA-26] the projection’s columns are exactly the catalogue’s plus each property’s, so a column added unlisted fails here (ADR 069)', async () => {
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'estimate', name: 'Estimate', type: 'duration' });
      await createProperty(tx, t.ctx, await t.schema(), { key: 'priority', name: 'Priority', type: 'select', options: [{ label: 'P1' }] });
    });
    await t.storage.mutate([task('a')]);
    const [row] = await queryTasks(t.ctx, await t.schema());
    const property = ['estimate', 'estimate__own', 'estimate__from', 'priority', 'priority__own', 'priority__from', 'priority__rank'];
    expect(Object.keys(row ?? {}).filter((c) => !ROW_FIELDS.includes(c)).sort()).toEqual([...TASKS_V_COLUMNS, ...property].sort());
  });

  it('[DATA-31] [FILT-16] a custom yes/no never set reads as no, in tasks_v and in filters; its own value stays unset (ADR 071)', async () => {
    await inTx(t.ctx, async (tx) => void (await createProperty(tx, t.ctx, await t.schema(), { key: 'urgent', name: 'Urgent', type: 'boolean' })));
    await t.storage.mutate([task('a')]);
    const s = await t.schema();
    const [row] = await queryTasks(t.ctx, s);
    expect(row).toMatchObject({ urgent: false, urgent__own: null });
    expect((await queryTasks(t.ctx, s, { filter: { not: { field: 'urgent', op: 'eq', value: true } } })).map((r) => r.title)).toEqual(['a']);
    expect(await queryTasks(t.ctx, s, { filter: { field: 'urgent', op: 'eq', value: false } })).toHaveLength(1);
  });

  it('[DATA-06] a stored status neither open nor done reads as open: in the row, in filters and in the open-subtask count (ADR 113)', async () => {
    await t.storage.mutate([task('parent'), task('stray', { parent_id: id('parent'), status: 'cancelled' }), task('unset', { parent_id: id('parent'), status: null }), task('finished', { parent_id: id('parent'), status: 'done' })]);
    const s = await t.schema();
    const rows = Object.fromEntries((await queryTasks(t.ctx, s)).map((r) => [r.title, r]));
    expect([rows.stray?.status, rows.unset?.status, rows.finished?.status]).toEqual(['open', 'open', 'done']);
    expect(rows.parent).toMatchObject({ open_child_count: 2, open_descendant_count: 2 });
    const open = await queryTasks(t.ctx, s, { filter: { field: 'status', op: 'eq', value: 'open' } });
    expect(open.map((r) => r.title).sort()).toEqual(['parent', 'stray', 'unset']);
    const done = await queryTasks(t.ctx, s, { filter: { field: 'status', op: 'eq', value: 'done' } });
    expect(done.map((r) => r.title)).toEqual(['finished']);
  });

  it('[DATA-15] exposes one typed column per property, with a rank for selects', async () => {
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'priority', name: 'Priority', type: 'select', options: [{ label: 'P1' }, { label: 'P2' }] });
    });
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'context', name: 'Context', type: 'multi_select', options: [{ label: 'laptop' }] });
    });
    const schema = await t.schema();
    const prop = (key: string) => {
      const found = schema.properties.find((p) => p.key === key);
      if (!found) throw new Error(`no property ${key}`);
      return found.id;
    };
    await t.storage.mutate([task('a'), task('b')]);
    await t.storage.mutate([
      { type: 'insert', table: 'task_prop', values: { task_id: id('a'), property_id: prop('priority'), value: JSON.stringify(optionId(schema, 'priority', 'P2')) } },
      { type: 'insert', table: 'task_option', values: { task_id: id('a'), property_id: prop('context'), option_id: optionId(schema, 'context', 'laptop') } }, // [DATA-40]
      { type: 'insert', table: 'task_prop', values: { task_id: id('b'), property_id: prop('priority'), value: JSON.stringify(optionId(schema, 'priority', 'P1')), isDeleted: 1 } },
    ]);
    const rows = await byTitle();
    expect(rows.a).toMatchObject({ priority: optionId(schema, 'priority', 'P2'), priority__rank: 1, context: [optionId(schema, 'context', 'laptop')] });
    expect(rows.b).toMatchObject({ priority: null, priority__rank: null, context: null });
  });

  it('[DATA-12] a select whose every option was removed on another device still reads: its value kept, ranked nothing (found by sync-repair.spec.ts:24)', async () => {
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'priority', name: 'Priority', type: 'select', options: [{ label: 'P1' }] });
    });
    const schema = await t.schema();
    const p1 = optionId(schema, 'priority', 'P1');
    const def = schema.properties.find((p) => p.key === 'priority');
    if (!def) throw new Error('no priority');
    await t.storage.mutate([task('a')]);
    await t.storage.mutate([{ type: 'insert', table: 'task_prop', values: { task_id: id('a'), property_id: def.id, value: JSON.stringify(p1) } }]);
    await t.storage.mutate([{ type: 'update', table: 'property_def', id: def.id, values: { options: '[]' } }]); // as another device's write arrives
    const rows = await byTitle();
    expect(rows.a).toMatchObject({ priority: p1, priority__rank: null });
    expect((await queryTasks(t.ctx, await t.schema(), { filter: { field: 'priority', op: 'not_empty' } })).map((r) => r.title)).toEqual(['a']);
  });

  it('[DATA-12] the projection runs with a property of every type and no options (the class of the test above: SQL built from a list that can be empty)', async () => {
    for (const type of PROPERTY_TYPES) {
      await inTx(t.ctx, async (tx) => {
        await createProperty(tx, t.ctx, await t.schema(), { key: `p_${type}`, name: `P ${type}`, type });
      });
    }
    await t.storage.mutate([task('a')]);
    expect((await liveTasks(t)).map((r) => r.title)).toEqual(['a']);
  });

  it('[DATA-14] [DATA-40] a multi-select is its live task_option rows, in the options’ order, over a list not yet moved; none inherits', async () => {
    await inTx(t.ctx, async (tx) => {
      await createProperty(tx, t.ctx, await t.schema(), { key: 'context', name: 'Context', type: 'multi_select', options: [{ label: 'laptop' }, { label: 'phone' }, { label: 'errand' }] });
    });
    let schema = await t.schema();
    const p = schema.properties.find((x) => x.key === 'context')!;
    await t.storage.mutate([{ type: 'update', table: 'property_def', id: p.id, values: { inherited: 1 } }]);
    schema = await t.schema();
    const [laptop, phone, errand] = ['laptop', 'phone', 'errand'].map((l) => optionId(schema, 'context', l)) as [string, string, string];
    const option = (task: string, o: string, isDeleted = 0): MutationOp => ({ type: 'insert', table: 'task_option', values: { task_id: id(task), property_id: p.id, option_id: o, isDeleted } });
    await t.storage.mutate([task('a'), task('b', { parent_id: id('a') }), task('c')]);
    await t.storage.mutate([option('a', errand), option('a', laptop), option('a', phone, 1), option('c', phone)]);
    await t.storage.mutate([{ type: 'insert', table: 'task_prop', values: { task_id: id('c'), property_id: p.id, value: JSON.stringify([errand]) } }]);
    const rows = await byTitle();
    expect(rows.a).toMatchObject({ context: [laptop, errand], context__own: [laptop, errand], context__from: id('a') });
    expect(rows.b).toMatchObject({ context: [laptop, errand], context__own: null, context__from: id('a') }); // no live row: inherited
    expect(rows.c).toMatchObject({ context: [phone] }); // rows over a list not yet moved
  });

  it('[DATA-16] computes depth, root, ancestors and child counts', async () => {
    await t.storage.mutate([task('r'), task('c1', { parent_id: id('r') }), task('c2', { parent_id: id('r'), status: 'done' }), task('g', { parent_id: id('c1') })]);
    const rows = await byTitle();
    expect(rows.r).toMatchObject({ depth: 0, root_id: id('r'), ancestor_ids: [], child_count: 2, open_child_count: 1, is_leaf: 0 });
    expect(rows.c1).toMatchObject({ depth: 1, root_id: id('r'), ancestor_ids: [id('r')], child_count: 1 });
    expect(rows.g).toMatchObject({ depth: 2, root_id: id('r'), ancestor_ids: [id('c1'), id('r')], child_count: 0, is_leaf: 1 });
  });

  it('[TREE-08] a parent cycle neither loops nor errors; its members have no depth', async () => {
    await t.storage.mutate([task('x', { parent_id: id('y') }), task('y', { parent_id: id('x') }), task('z', { parent_id: id('x') }), task('ok')]);
    const rows = await byTitle();
    expect(await titles()).toEqual(['ok', 'x', 'y', 'z']);
    expect(rows.x).toMatchObject({ depth: null, root_id: null, ancestor_ids: undefined });
    expect(rows.z).toMatchObject({ depth: null }); // below a cycle, so unreachable from a root too
    expect(rows.ok).toMatchObject({ depth: 0 });
  });

  it('treats a task whose parent was deleted as top level', async () => {
    await t.storage.mutate([task('p'), task('c', { parent_id: id('p') })]);
    await t.storage.mutate([{ type: 'update', table: 'task', id: id('p'), values: { isDeleted: 1 } }]);
    expect(await liveTasks(t)).toMatchObject([{ title: 'c', depth: 0, root_id: id('c') }]);
  });
});
