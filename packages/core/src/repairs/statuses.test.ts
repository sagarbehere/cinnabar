import { describe, expect, it } from 'vitest';
import { maintenance, repairToast } from '../maintenance';
import { createTestCore, readTask, storedRows, type TestCore } from '../testing';

// [DATA-06] A task row whose stored status is neither open nor done (ADR 113).

/** A task whose status is stored as given, as another device or an older version could leave it. */
async function stored(t: TestCore, status: string | null, completed_at: string | null = null): Promise<string> {
  const id = await t.task({ title: 'Plan trip' });
  await t.storage.mutate([{ type: 'update', table: 'task', id, values: { status, completed_at } }]);
  return id;
}

describe('a stored status neither open nor done', () => {
  it('[DATA-06] is written open, with completed_at cleared, in id order, signed repair, with no toast; then nothing is left', async () => {
    const t = createTestCore();
    const a = await stored(t, 'cancelled', '2026-09-27T08:00:00.000Z');
    const b = await stored(t, null);
    const report = await maintenance(t.ctx);
    expect(report.statuses).toEqual([a, b].sort());
    for (const id of [a, b]) {
      const [row] = await storedRows(t, 'task', { id });
      expect({ status: row!.status, completed_at: row!.completed_at, updated_by: row!.updated_by }).toEqual({ status: 'open', completed_at: null, updated_by: 'repair' });
    }
    expect(repairToast(report)).toBeNull();
    expect((await maintenance(t.ctx)).statuses).toEqual([]);
  });

  it('[DATA-06] reads as open before the repair too, so the repair changes nothing anyone sees', async () => {
    const t = createTestCore();
    const id = await stored(t, 'cancelled');
    expect((await readTask(t, id)).status).toBe('open');
  });

  it('[DATA-06] leaves open and done rows alone', async () => {
    const t = createTestCore();
    await t.task({ title: 'Open' });
    await stored(t, 'done', '2026-09-27T08:00:00.000Z');
    expect((await maintenance(t.ctx)).statuses).toEqual([]);
  });
});
