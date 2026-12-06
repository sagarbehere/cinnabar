import { describe, expect, it } from 'vitest';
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
});
