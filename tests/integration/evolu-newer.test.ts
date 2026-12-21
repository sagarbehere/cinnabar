import { describe, expect, it } from 'vitest';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';
import { completeTasks } from '../../packages/core/src/operations/tasks';
import { coreOn, readTask, repeatStored, runOp, storedRows } from '../../packages/core/src/testing';
import { openTestEvolu } from '../../packages/storage/src/testing';
import { testDir } from '../setup/test-dir';

// ADR 250 decision 11 (a), on real Evolu: a database a newer build opened holds that build's columns and tables in its
// own tables, not set aside, so a build rolled back to this version still finds them newer.

describe('newer data a newer build left in the database (ADR 250 decision 11)', () => {
  it('a column and a table a newer build created are named once this version opens the database again', async () => {
    const at = { isolated: true, dir: testDir('cinnabar-newer'), memoryOnly: false } as const;
    const newer = await openTestEvolu('newer-build', {
      ...at,
      newerSchema: { task: { flavour: 'text' }, flavours: { name: 'text' } },
    });
    const { mnemonic } = newer;
    await newer.adapter.mutate([
      { type: 'upsert', table: 'task', id: newer.adapter.createId(), values: { title: 'Plan trip' } },
    ]);
    await newer.dispose();
    const older = await openTestEvolu('newer-build', { ...at, mnemonic });
    expect(await older.adapter.newerData()).toEqual(expect.arrayContaining(['flavours.name', 'task.flavour']));
    await older.dispose();
  });

  it('[DATA-23] a repeating task completed on such a database: its copy leaves out the column where null, and is refused, in words, where it holds a value', async () => {
    const at = { isolated: true, dir: testDir('cinnabar-newer-copy'), memoryOnly: false } as const;
    const newer = await openTestEvolu('newer-copy', { ...at, newerSchema: { task: { flavour: 'text' } } });
    const { mnemonic } = newer;
    const before = coreOn(newer.adapter, { device: 'newer-build' });
    const daily = async (title: string) => {
      const id = await before.task({ title, do_date: FIXTURE_TODAY });
      await repeatStored(before, id, 'FREQ=DAILY');
      return id;
    };
    const plain = await daily('Water plants');
    const held = await daily('Feed the cat');
    await newer.newerWrite!('task', { id: held, flavour: 'mint' }); // as the newer build would write it
    await newer.dispose();
    const older = await openTestEvolu('newer-copy', { ...at, mnemonic });
    const t = coreOn(older.adapter, { device: 'this-build' });
    expect((await storedRows(t, 'task', { id: plain }))[0]).toHaveProperty('flavour', null); // the column is there

    await runOp(t, completeTasks, { ids: [plain] });
    const copies = (await storedRows(t, 'task')).filter((r) => r.repeat_of === plain);
    expect(copies.map((r) => [r.status, r.flavour])).toEqual([['done', null]]);
    expect(await readTask(t, plain)).toMatchObject({ status: 'open', do_date: '2026-09-28' });

    await expect(runOp(t, completeTasks, { ids: [held] })).rejects.toThrow(
      'This task holds data from a newer version of Cinnabar (fields this version doesn’t know: task.flavour). Update the app, then try again.',
    );
    expect(await readTask(t, held)).toMatchObject({ status: 'open', do_date: FIXTURE_TODAY });
    await older.dispose();
  });
});
