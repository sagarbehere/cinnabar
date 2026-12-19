// [DATA-69] ADR 260: a task's kind as stored and read. Only a reminder's is stored (decision 14): a task's is none, never
// `task`, and no insert, copy or import writes the column for a task, so an older replica meets it only once a reminder
// exists. Anything stored but `reminder` reads as a task.
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import type { MutationOp } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { exportData } from './export';
import { importData } from './operations/import';
import { completeTasks, updateTasks } from './operations/tasks';
import { isDismissed, kindColumn, kindOf, knownKind, withKindAsStored } from './task-kind';
import {
  createTestCore,
  readTask,
  repeatStored,
  runOp,
  storedAs,
  storedRows,
  syncedWritesDuring,
  type TestCore,
} from './testing';
import { inTx } from './tx';
import { matchingIds } from './into-view';
import { parseFilter } from '@cinnabar/filter';

/** The task rows `run` sent to storage, as values: what sync would carry. */
async function taskWrites(t: TestCore, run: () => Promise<unknown>) {
  const { ops } = await syncedWritesDuring(t, run);
  return ops.filter((op): op is Extract<MutationOp, { values: unknown }> => op.table === 'task' && 'values' in op);
}

describe('[DATA-69] a task’s kind as stored', () => {
  it('[DATA-69] anything stored but `reminder` reads as a task; a write sets `reminder` or none, never `task`', () => {
    expect([null, undefined, '', 'task', 'Reminder', 'note', 1].map(kindOf)).toEqual(Array(7).fill('task'));
    expect(kindOf('reminder')).toBe('reminder');
    expect([null, 'task', 'reminder'].map(knownKind)).toEqual([true, true, true]);
    expect(['', 'note', 'Reminder', 1].map(knownKind)).toEqual([false, false, false, false]);
    expect([kindColumn('task'), kindColumn('reminder'), kindColumn(null)]).toEqual([null, 'reminder', null]);
  });

  it('[UI-122] only a done reminder is dismissed: a done task is done, an open reminder is open', () => {
    const states = [
      { kind: 'reminder', status: 'done' },
      { kind: 'reminder', status: 'open' },
      { kind: 'task', status: 'done' },
    ] as const;
    expect(states.map(isDismissed)).toEqual([true, false, false]);
  });

  it('[DATA-69] decision 14: a copy or an import leaves out a task’s kind, unless it writes over a stored one', () => {
    expect(withKindAsStored({ title: 'a', kind: null })).toEqual({ title: 'a' });
    expect(withKindAsStored({ title: 'a', kind: 'task' })).toEqual({ title: 'a' });
    expect(withKindAsStored({ title: 'a' })).toEqual({ title: 'a' });
    expect(withKindAsStored({ title: 'a', kind: 'reminder' })).toEqual({ title: 'a', kind: 'reminder' });
    expect(withKindAsStored({ title: 'a', kind: null }, { kind: null })).toEqual({ title: 'a' });
    expect(withKindAsStored({ title: 'a', kind: null }, { kind: 'reminder' })).toEqual({ title: 'a', kind: null }); // the file's task
    expect(withKindAsStored({ title: 'a' }, { kind: 'reminder' })).toEqual({ title: 'a' }); // a row that doesn't name the column
  });

  it('[DATA-69] [FILT-31] every stored form reads through `tasks_v` as the filter sees it', async () => {
    const t = createTestCore();
    const stored = ['reminder', null, '', 'Reminder', 'note', 'task'] as const;
    const ids: string[] = [];
    for (const v of stored) ids.push(await storedAs(t, { kind: v }));
    expect(await Promise.all(ids.map(async (id) => (await readTask(t, id)).kind))).toEqual([
      'reminder',
      'task',
      'task',
      'task',
      'task',
      'task',
    ]);
    const schema = await t.schema();
    const of = async (text: string) => {
      const p = parseFilter(text, schema.filter);
      if (!p.ok) throw new Error(p.error.message);
      return [...(await matchingIds(t.ctx, schema, p.filter, ids))].sort();
    };
    expect(await of('kind = reminder')).toEqual([ids[0]]);
    expect(await of('kind = task')).toEqual(ids.slice(1).sort());
  });

  it('[DATA-69] decision 14: a task’s insert writes no kind; a reminder’s writes it', async () => {
    const t = createTestCore();
    const [task] = await taskWrites(t, () => t.task({ title: 'Call plumber' }));
    expect(task?.values).not.toHaveProperty('kind');
    const [asTask] = await taskWrites(t, () => t.task({ title: 'Call plumber', kind: 'task' }));
    expect(asTask?.values).not.toHaveProperty('kind');
    const [reminder] = await taskWrites(t, () => t.task({ title: 'Dentist', kind: 'reminder' }));
    expect(reminder?.values).toMatchObject({ kind: 'reminder' });
  });

  it('[DATA-69] decision 14: making a task a task writes nothing; a reminder made a task writes none; another value is refused', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Dentist' });
    const set = (kind: string) => runOp(t, updateTasks, { ids: [id], patch: { kind } });
    expect(await taskWrites(t, () => set('task'))).toEqual([]);
    expect((await taskWrites(t, () => set('reminder')))[0]?.values).toMatchObject({ kind: 'reminder' });
    expect((await readTask(t, id)).kind).toBe('reminder');
    expect((await taskWrites(t, () => set('task')))[0]?.values).toMatchObject({ kind: null });
    expect((await storedRows(t, 'task', { id }))[0]?.kind).toBeNull();
    await expect(set('note')).rejects.toThrow('A task’s kind is task or reminder.');
  });

  it('[DATA-69] [DATA-57] decision 14: a repeating task’s done copy writes no kind; a repeating reminder’s copy is a dismissed reminder', async () => {
    const t = createTestCore();
    const water = await t.task({ title: 'Water plants', do_date: FIXTURE_TODAY });
    const birthday = await t.task({ title: 'Mum’s birthday', do_date: FIXTURE_TODAY, kind: 'reminder' });
    for (const id of [water, birthday]) await repeatStored(t, id, 'FREQ=DAILY');
    const complete = (id: string) => () => runOp(t, completeTasks, { ids: [id] });
    const copyOf = (writes: { id: string; values: unknown }[], series: string) =>
      writes.find((w) => w.id !== series)?.values as Record<string, unknown> | undefined;
    const waterCopy = copyOf(await taskWrites(t, complete(water)), water);
    expect(waterCopy).toMatchObject({ status: 'done', repeat_of: water });
    expect(waterCopy).not.toHaveProperty('kind');
    expect(copyOf(await taskWrites(t, complete(birthday)), birthday)).toMatchObject({
      status: 'done',
      kind: 'reminder',
      repeat_of: birthday,
    });
    expect(await readTask(t, birthday)).toMatchObject({ kind: 'reminder', status: 'open' }); // the series moved on, still one
  });

  it('[DATA-69] [EXP-01] [EXP-02] [EXP-09] export carries a reminder; an import writes no task’s kind; another value is refused', async () => {
    const from = createTestCore();
    const task = await from.task({ title: 'Call plumber' });
    const reminder = await from.task({ title: 'Dentist', kind: 'reminder' });
    const file = await exportData(from.ctx);
    const rows = file.tables.task as Record<string, unknown>[];
    expect(rows.find((r) => r.id === reminder)?.kind).toBe('reminder');

    const into = createTestCore();
    const writes = await taskWrites(into, () =>
      inTx(
        into.ctx,
        async (tx) => void (await importData(tx, into.ctx, { text: JSON.stringify(file), mode: 'empty' })),
      ),
    );
    expect(writes.find((w) => w.id === task)?.values).not.toHaveProperty('kind');
    expect(writes.find((w) => w.id === reminder)?.values).toMatchObject({ kind: 'reminder' });
    expect((await readTask(into, reminder)).kind).toBe('reminder');

    const bad = {
      ...file,
      tables: { ...file.tables, task: rows.map((r) => (r.id === task ? { ...r, kind: 'note' } : r)) },
    };
    const other = createTestCore();
    await expect(
      inTx(
        other.ctx,
        async (tx) => void (await importData(tx, other.ctx, { text: JSON.stringify(bad), mode: 'empty' })),
      ),
    ).rejects.toThrow('kind is task or reminder');
  });

  it('[DATA-69] [EXP-03] decision 14: an older version’s export, merged in with a newer row, leaves a reminder a reminder', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Mum’s birthday', kind: 'reminder' });
    const file = await exportData(t.ctx);
    const rows = file.tables.task as Record<string, unknown>[];
    // as a version before the kind exported it, the task renamed there since: no `kind` column, a newer row
    const older = rows.map((r) => {
      if (r.id !== id) return r;
      const { kind: _none, ...rest } = r;
      return { ...rest, title: 'Mum’s 70th birthday', updatedAt: '2099-01-01T00:00:00.000Z' };
    });
    const merged = { ...file, tables: { ...file.tables, task: older } };
    await inTx(
      t.ctx,
      async (tx) => void (await importData(tx, t.ctx, { text: JSON.stringify(merged), mode: 'merge' })),
    );
    expect(await readTask(t, id)).toMatchObject({ title: 'Mum’s 70th birthday', kind: 'reminder' });
  });
});
