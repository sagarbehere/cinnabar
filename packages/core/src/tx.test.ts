import { describe, expect, it, vi } from 'vitest';
import { createTestCore, storedRows } from './testing';
import { Tx } from './tx';
import { revert } from './undo-rows';

// The transaction's record of what to undo ([CMD-15], [CMD-16]).

describe('Tx.upsertKnown (ADR 063)', () => {
  it('[CMD-16] records a row the caller already read, with no query of its own: undo puts back its columns and deletes a new row', async () => {
    const t = createTestCore();
    const kept = t.storage.idFromString('tx kept');
    const added = t.storage.idFromString('tx added');
    await t.storage.mutate([{ type: 'upsert', table: 'setting', id: kept, values: { key: 'week_start', value: '1', isDeleted: 0 } }]);
    const [current] = await storedRows(t, 'setting', { id: kept });
    const queries = vi.spyOn(t.storage, 'query');
    const tx = new Tx(t.ctx);
    tx.upsertKnown('setting', kept, { value: '7' }, current);
    tx.upsertKnown('setting', added, { key: 'theme', value: 'dark' }, undefined);
    const set = await tx.commit();
    expect(queries).not.toHaveBeenCalled();
    queries.mockRestore();
    expect((await storedRows(t, 'setting', { id: kept }))[0]).toMatchObject({ value: '7' });
    await revert(t.ctx, set);
    expect((await storedRows(t, 'setting', { id: kept }))[0]).toMatchObject({ value: '1', isDeleted: 0 });
    expect((await storedRows(t, 'setting', { id: added }))[0]).toMatchObject({ isDeleted: 1 });
  });
});
