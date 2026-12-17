import { readAheadTx } from './chunks';
import { oneLineName } from './one-line';
import { dateGroup } from './date-group';
import { propertyByKey } from './query';
import { describe, expect, it, vi } from 'vitest';
import { changeOption } from './operations/task-lists';
import { setSettingTx } from './settings';
import { addTagTx, removeTagTx } from './task-tags';
import { setPropertyTx } from './tasks';
import {
  addMockProperties,
  createTestCore,
  optionId,
  OTHER_DEVICE,
  storedRows,
  type TestCore,
  writtenElsewhere,
} from './testing';
import { Tx, inTx } from './tx';
import { revert } from './undo-rows';

// The transaction's record of what to undo ([CMD-15], [CMD-16]).

describe('Tx.upsertKnown (ADR 063)', () => {
  it('[CMD-16] records a row the caller already read, with no query of its own: undo puts back its columns and deletes a new row', async () => {
    const t = createTestCore();
    const kept = t.storage.idFromString('tx kept');
    const added = t.storage.idFromString('tx added');
    await writtenElsewhere(t, 'setting', kept, { key: 'week_start', value: '1', isDeleted: 0 });
    const [current] = await storedRows(t, 'setting', { id: kept });
    const queries = vi.spyOn(t.storage, 'query');
    const tx = new Tx(t.ctx);
    tx.upsertKnown('setting', kept, { value: '7' }, current);
    tx.upsertKnown('setting', added, { key: 'theme', value: 'dark' }, undefined);
    const set = await tx.commit([]);
    expect(queries).not.toHaveBeenCalled();
    queries.mockRestore();
    expect((await storedRows(t, 'setting', { id: kept }))[0]).toMatchObject({ value: '7' });
    await revert(t.ctx, set);
    expect((await storedRows(t, 'setting', { id: kept }))[0]).toMatchObject({ value: '1', isDeleted: 0 });
    expect((await storedRows(t, 'setting', { id: added }))[0]).toMatchObject({ isDeleted: 1 });
  });
});

describe('Tx.readAhead (B-86)', () => {
  /** A row's originals without what differs between two test cores (each makes its own ids and keys). */
  const sameCore = (row: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(row).filter(([c]) => c !== 'id' && c !== 'order_key'));
  /**
   * One step on three tasks, with or without their rows read ahead: `a` written before the read-ahead, `b` after it,
   * `c` read ahead and left alone, `gone` a setting read ahead though nothing stored it, then written by an upsert.
   */
  async function step(readAhead: boolean) {
    const t = createTestCore();
    const [a, b, c] = [await t.task({ title: 'A' }), await t.task({ title: 'B' }), await t.task({ title: 'C' })];
    const gone = t.storage.idFromString('tx read ahead, never stored');
    const queries = vi.spyOn(t.storage, 'query');
    const set = await inTx(t.ctx, async (tx) => {
      await tx.update('task', a as string, { title: oneLineName('A1') });
      if (readAhead) await readAheadTx(tx, t.ctx, 'task', [a as string, b as string, c as string]);
      if (readAhead) await readAheadTx(tx, t.ctx, 'setting', [gone]); // no row: remembered as absent, as Rename a tag's new tag rows
      const before = queries.mock.calls.length;
      await tx.update('task', a as string, { notes: 'A2' });
      await tx.update('task', b as string, { title: oneLineName('B'), notes: 'kept' }); // the title as it is: only the notes change
      await tx.upsert('setting', gone, { key: 'week_start', value: '7' });
      if (readAhead) expect(queries.mock.calls.length - before, 'the writes after the read-ahead read nothing').toBe(0);
    });
    queries.mockRestore();
    await revert(t.ctx, set);
    const after = (await storedRows(t, 'task', {})).map((r) => `${String(r.title)}:${String(r.notes ?? '')}`).sort();
    return {
      forward: set.forward.map((op) => [op.type, op.table, op.values]),
      rows: set.rows.map((r) => [r.table, r.created, sameCore(r.original), r.after]),
      reverted: after,
    };
  }

  it('[CMD-16] the same change set, undo and refusals as each row read alone: a row touched earlier keeps its first originals, one read ahead but unwritten is no part of the step', async () => {
    const [plain, ahead] = [await step(false), await step(true)];
    expect(ahead).toEqual(plain);
    expect(ahead.forward.map(([type, table]) => `${String(type)} ${String(table)}`)).toEqual([
      'update task',
      'update task',
      'update task',
      'upsert setting',
    ]);
  });

  it('[CMD-16] an id read ahead with no row is refused by update, as when it is read alone', async () => {
    const t = createTestCore();
    const nowhere = t.storage.idFromString('tx read ahead nowhere');
    await expect(
      inTx(t.ctx, async (tx) => {
        await readAheadTx(tx, t.ctx, 'task', [nowhere]);
        await tx.update('task', nowhere, { title: oneLineName('Ghost') });
      }),
    ).rejects.toThrow('That doesn’t exist.');
  });
});

describe('an update needs its row (R-120, Q66, ADR 084)', () => {
  it('an update of an id nothing wrote is refused and writes nothing, where storage would make a partial row', async () => {
    const t = createTestCore();
    const nowhere = t.storage.idFromString('tx nowhere');
    await expect(inTx(t.ctx, (tx) => tx.update('task', nowhere, { title: oneLineName('Ghost') }))).rejects.toThrow(
      'That doesn’t exist.',
    );
    expect(await storedRows(t, 'task', { id: nowhere })).toEqual([]);
  });

  it('a row inserted earlier in the same step, or deleted, can be updated', async () => {
    const t = createTestCore();
    let id = '';
    await inTx(t.ctx, async (tx) => {
      id = tx.insert('task', { title: oneLineName('New'), status: 'open', order_key: 'a0' });
      await tx.update('task', id, { notes: 'Later' });
    });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ title: 'New', notes: 'Later' });
    const gone = t.storage.idFromString('tx gone');
    await writtenElsewhere(t, 'task', gone, { title: 'Gone', status: 'open', order_key: 'a1', isDeleted: 1 });
    await inTx(t.ctx, (tx) => tx.update('task', gone, { title: oneLineName('Still there') }));
    expect((await storedRows(t, 'task', { id: gone }))[0]).toMatchObject({ title: 'Still there' });
  });

  it('a row upserted earlier in the step can be updated; touching a row that isn’t there is refused (review F1 of 4cdd9ad)', async () => {
    const t = createTestCore();
    const upserted = t.storage.idFromString('tx upserted');
    await inTx(t.ctx, async (tx) => {
      await tx.upsert('task', upserted, { title: oneLineName('New'), status: 'open', order_key: 'a0' });
      await tx.update('task', upserted, { notes: 'Later' });
    });
    expect((await storedRows(t, 'task', { id: upserted }))[0]).toMatchObject({ title: 'New', notes: 'Later' });
    const nowhere = t.storage.idFromString('tx touched nowhere');
    await expect(inTx(t.ctx, (tx) => tx.touch('task', nowhere))).rejects.toThrow('That doesn’t exist.');
    expect(await storedRows(t, 'task', { id: nowhere })).toEqual([]);
  });
});

describe('a write writes only what it changes (ADR 084)', () => {
  const setup = async () => {
    const t = createTestCore();
    const id = t.storage.idFromString('tx changed');
    await writtenElsewhere(
      t,
      'task',
      id,
      {
        title: 'A',
        notes: 'n',
        status: 'done',
        completed_at: '2026-09-27T08:00:00.000Z',
        parent_id: null,
        order_key: 'a0',
        isDeleted: 0,
      },
      { device: 'iphone' },
    );
    return { t, id };
  };

  it('[DATA-09] an update leaves out the columns that already hold its value', async () => {
    const { t, id } = await setup();
    const tx = new Tx(t.ctx);
    await tx.update('task', id, { title: oneLineName('A'), notes: 'changed', updated_by: 'mac-studio' });
    expect((await tx.commit([])).forward.map((op) => op.values)).toEqual([
      { notes: 'changed', updated_by: 'mac-studio' },
    ]);
  });

  it('[DATA-09] an update that changes nothing writes nothing, not even who wrote it, and is no part of the step', async () => {
    const { t, id } = await setup();
    const tx = new Tx(t.ctx);
    await tx.update('task', id, { title: oneLineName('A'), notes: 'n', updated_by: 'mac-studio' });
    const set = await tx.commit([]);
    expect([set.forward, set.rows]).toEqual([[], []]);
  });

  it('[DATA-09] a column of a group that moves together is written with the rest of the group as given', async () => {
    const { t, id } = await setup();
    const tx = new Tx(t.ctx);
    await tx.update('task', id, { status: 'done', completed_at: '2026-09-27T10:00:00.000Z' });
    expect((await tx.commit([])).forward.map((op) => op.values)).toEqual([
      { status: 'done', completed_at: '2026-09-27T10:00:00.000Z', updated_by: t.ctx.device },
    ]); // signed by Tx (R-85)
  });

  it('[DATA-09] Tx signs every write to a task with the context’s device, only along with a change; a write that names its signer keeps it; other tables aren’t signed (R-85)', async () => {
    const { t, id } = await setup();
    const tx = new Tx({ ...t.ctx, device: 'iPhone' });
    await tx.update('task', id, { title: oneLineName('A') }); // what it holds: nothing to write, so nothing signed
    await tx.update('task', id, { notes: 'x' });
    const other = tx.insert('sidebar_group', { name: oneLineName('Work'), order_key: 'a0' });
    const { forward } = await tx.commit([]);
    expect(forward.map((op) => op.values)).toEqual([
      { notes: 'x', updated_by: 'iPhone' },
      { name: 'Work', order_key: 'a0', isDeleted: 0 },
    ]);
    expect(forward.map((op) => ('id' in op ? op.id : null))).toEqual([id, other]);
    const undo = new Tx(t.ctx);
    await undo.update('task', id, { notes: null, updated_by: 'Mac' }); // as undo signs: its own value kept
    expect((await undo.commit([])).forward.map((op) => op.values)).toEqual([{ notes: null, updated_by: 'Mac' }]);
  });

  it('[DATA-09] a write that only signs the task (its tags changed) is written when the signer differs', async () => {
    const { t, id } = await setup();
    const tx = new Tx(t.ctx);
    await tx.update('task', id, { updated_by: 'mac-studio' });
    expect((await tx.commit([])).forward.map((op) => op.values)).toEqual([{ updated_by: 'mac-studio' }]);
  });

  it('[DATA-09] an upsert of a row that holds its values writes nothing; one that revives a deleted row writes the lifecycle whole', async () => {
    const t = createTestCore();
    const tag = t.storage.idFromString('tx tag');
    await writtenElsewhere(t, 'task', tag, {
      title: 'A',
      status: 'open',
      order_key: 'a0',
      isDeleted: 1,
      deleted_at: '2026-09-27T08:00:00.000Z',
      purged_at: null,
    });
    const same = new Tx(t.ctx);
    await same.upsert('task', tag, { title: oneLineName('A'), isDeleted: 1 });
    expect((await same.commit([])).forward).toEqual([]);
    const revive = new Tx(t.ctx);
    await revive.upsert('task', tag, { title: oneLineName('A'), isDeleted: 0, deleted_at: null, purged_at: null });
    expect((await revive.commit([])).forward.map((op) => op.values)).toEqual([
      { isDeleted: 0, deleted_at: null, purged_at: null, updated_by: t.ctx.device },
    ]); // signed by Tx (R-85)
  });

  it('[DATA-09] upsertKnown compares with the row the caller read, as an import does', async () => {
    const t = createTestCore();
    const id = t.storage.idFromString('tx known');
    await writtenElsewhere(t, 'setting', id, { key: 'week_start', value: '1', isDeleted: 0 });
    const [current] = await storedRows(t, 'setting', { id });
    const tx = new Tx(t.ctx);
    tx.upsertKnown('setting', id, { key: 'week_start', value: '7', isDeleted: 0 }, current);
    expect((await tx.commit([])).forward.map((op) => op.values)).toEqual([{ value: '7' }]);
  });
});

describe('a row brought back loses its undone mark (ADR 089)', () => {
  /** Runs `write` as a step, undoes it, and runs it again as a new step. */
  const writeUndoWriteAgain = async (t: TestCore, write: (tx: Tx) => Promise<unknown>) => {
    const step = await inTx(t.ctx, async (tx) => void (await write(tx)));
    expect(step.rows.length).toBeGreaterThan(0);
    await revert(t.ctx, step);
    await inTx(t.ctx, async (tx) => void (await write(tx)));
  };
  const marks = async (
    t: TestCore,
    table: 'task_tag' | 'task_prop' | 'task_option' | 'setting',
    where: Record<string, string> = {},
  ) => (await storedRows(t, table, where)).map((r) => [r.isDeleted, r.creation_undone ?? null]);

  it('[EXP-05] [DATA-37] a tag, a value, an option and a setting added, undone and added again carry no mark', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await t.schema();
    const task = await t.task({ title: 'Plan trip' });
    await writeUndoWriteAgain(t, (tx) => addTagTx(tx, t.ctx, task, 'work'));
    await writeUndoWriteAgain(t, (tx) => setPropertyTx(tx, t.ctx, s, task, 'estimate', 30));
    await writeUndoWriteAgain(t, (tx) =>
      changeOption(tx, t.ctx, s, {
        ids: [task],
        id: propertyByKey(s, 'context', { flagged: false }).id,
        add: [optionId(s, 'context', 'Phone')],
      }),
    );
    await writeUndoWriteAgain(t, (tx) => setSettingTx(tx, t.ctx, 'week_start', 7));
    for (const table of ['task_tag', 'task_prop', 'task_option'] as const)
      expect(await marks(t, table, { task_id: task })).toEqual([[0, null]]);
    expect(await marks(t, 'setting')).toEqual([[0, null]]);
  });

  it('[EXP-05] a write that leaves the row deleted keeps the mark', async () => {
    const t = createTestCore();
    const task = await t.task({ title: 'Plan trip' });
    const step = await inTx(t.ctx, (tx) => addTagTx(tx, t.ctx, task, 'work'));
    await revert(t.ctx, step);
    await inTx(t.ctx, (tx) => removeTagTx(tx, t.ctx, task, 'work'));
    expect(await marks(t, 'task_tag', { task_id: task })).toEqual([[1, 1]]);
  });
});

describe('JSON columns compared by value (ADR 126)', () => {
  it('[DATA-09] a stored filter in another key order, "updated" to the same filter, writes nothing; a text column compares as text', async () => {
    const t = createTestCore();
    const id = 'v-json';
    await writtenElsewhere(t, 'view', id, {
      name: '{"b":1,"a":2}',
      filter: '{"value":"x","op":"contains","field":"title"}',
      isDeleted: 0,
    }); // as another writer could leave it
    const tx = new Tx(t.ctx);
    await tx.update('view', id, {
      filter: JSON.stringify({ field: 'title', op: 'contains', value: 'x' }),
      name: oneLineName('{"a":2,"b":1}'),
    });
    const forward = (await tx.commit([])).forward.map((op) => op.values);
    expect(forward).toEqual([{ name: '{"a":2,"b":1}' }]); // the filter is the same value; a name is text, so it changed
  });
});

describe('one write per value in a step (ADR 157)', () => {
  const setup = async () => {
    const t = createTestCore();
    const id = t.storage.idFromString('tx once');
    await writtenElsewhere(t, 'task', id, {
      title: 'A',
      status: 'open',
      parent_id: null,
      order_key: 'a0',
      isDeleted: 0,
    });
    return { t, id };
  };

  it('a second, different write to one column in a step is refused, and nothing is written', async () => {
    const { t, id } = await setup();
    const twice = inTx(t.ctx, async (tx) => {
      await tx.update('task', id, { title: oneLineName('B'), notes: 'n' });
      await tx.update('task', id, { title: oneLineName('A') }); // changed back: still a second decision
    });
    await expect(twice).rejects.toThrow('One step wrote task.title');
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ title: 'A', notes: null });
    const created = inTx(t.ctx, async (tx) => {
      const n = tx.insert('task', { title: oneLineName('New'), status: 'open', order_key: 'a1' });
      await tx.upsert('task', n, { title: oneLineName('Other') });
    });
    await expect(created).rejects.toThrow('One step wrote task.title');
  });

  it('the same value again, another column, a signature, and a write over a declared re-plan are let through', async () => {
    const { t, id } = await setup();
    await inTx(t.ctx, async (tx) => {
      await tx.update('task', id, { title: oneLineName('B') });
      await tx.update('task', id, { title: oneLineName('B'), notes: 'n' });
      await tx.update('task', id, { updated_by: OTHER_DEVICE });
      await tx.update('task', id, { order_key: 'a2' }, { replan: true });
      await tx.update('task', id, { order_key: 'a3' }); // replaces the re-plan, and is firm again
    });
    expect((await storedRows(t, 'task', { id }))[0]).toMatchObject({ title: 'B', notes: 'n', order_key: 'a3' });
    const overFirm = inTx(t.ctx, async (tx) => {
      await tx.update('task', id, { order_key: 'c1' });
      await tx.update('task', id, { order_key: 'c2' }, { replan: true }); // a re-plan replaces no firm write
    });
    await expect(overFirm).rejects.toThrow('One step wrote task.order_key');
    const firm = inTx(t.ctx, async (tx) => {
      await tx.update('task', id, { order_key: 'b1' }, { replan: true });
      await tx.update('task', id, { order_key: 'b2' });
      await tx.update('task', id, { order_key: 'b3' });
    });
    await expect(firm).rejects.toThrow('One step wrote task.order_key');
  });
});

describe('a date’s group is written whole (R-376, ADR 200 decision 2)', () => {
  it('[DATA-46] a write naming part of a date group is refused, whichever way it writes; the whole group, or none of it, goes through', async () => {
    const t = createTestCore();
    const id = await t.task({ title: 'Send invoice' });
    const whole = dateGroup('due_date', '2026-11-09', '17:00', 'Europe/Stockholm');
    for (const part of [
      { due_date: '2026-11-10' },
      { due_time: '17:00' },
      { do_date: '2026-11-10' },
      { deadline: '2026-11-10', deadline_time: '08:00' },
    ]) {
      await expect(
        inTx(t.ctx, (tx) => tx.update('task', id, part)),
        JSON.stringify(part),
      ).rejects.toThrow(/without the rest of its date group/);
      await expect(
        inTx(t.ctx, async (tx) => void tx.insert('task', { title: oneLineName('x'), order_key: 'a0', ...part })),
      ).rejects.toThrow(/date group/);
      await expect(inTx(t.ctx, (tx) => tx.upsert('task', id, part))).rejects.toThrow(/date group/);
    }
    await inTx(t.ctx, (tx) => tx.update('task', id, { title: oneLineName('Send the invoice'), ...whole }));
    const [row] = await storedRows(t, 'task', { id });
    expect(row).toMatchObject({ title: 'Send the invoice', ...whole });
  });
});
