import { seedFixture } from '@cinnabar/core/seed';
import { createTestCore, storedRows, writtenElsewhere } from '@cinnabar/core/testing';
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

/** The storage, with the SQL of every read it is given kept in `reads`. */
function watchingReads(storage: StorageAdapter): { storage: StorageAdapter; reads: string[] } {
  const reads: string[] = [];
  const watched = new Proxy(storage, {
    get: (target, name, receiver) =>
      name === 'query'
        ? (q: Parameters<StorageAdapter['query']>[0]) => (reads.push(q.sql), target.query(q))
        : Reflect.get(target, name, receiver),
  });
  return { storage: watched, reads };
}

describe('the list first (ADR 181)', () => {
  it('[DATA-50] [VIEW-15] a start shows the list before it repairs, and a refresh lays out the view before it counts', async () => {
    const first = await createTestStore();
    await seedFixture(first.core.storage);
    await first.store.testing.idle();
    const [task] = await storedRows(first.core, 'task');
    await writtenElsewhere(first.core, [
      {
        table: 'task',
        id: String(task!.id),
        values: { due_date: '2026-09-28', due_time: '17:00', due_zone: 'Europe/Stockholm', due_at: null }, // a zone its writer didn't know
      },
    ]);

    const { storage, reads } = watchingReads(first.core.storage);
    const again = await createTestStore({
      storage,
      newAccount: false,
      device: first.core.ctx.device,
      clock: first.core.ctx.clock,
    });
    await again.store.testing.idle();
    expect((await storedRows(first.core, 'task')).find((r) => r.id === task!.id)?.due_at).not.toBeNull(); // repaired, in the job after the start
    const outline = reads.findIndex((sql) => sql.includes('marked AS MATERIALIZED'));
    const repair = reads.findIndex((sql) => sql.includes('due_at IS NULL'));
    const counts = reads.findIndex((sql) => sql.includes('coalesce(sum('));
    expect(outline).toBeGreaterThanOrEqual(0);
    expect(repair).toBeGreaterThan(outline); // the list's read before the repair's
    expect(counts).toBeGreaterThan(outline); // and before the counts'
  });

  it('[VIEW-15] [UI-04] the start counts the views in the job after it: the page, drawn when the start ends, waits for no count (ADR 181 decision 4)', async () => {
    const { store } = await createTestStore({ answersLater: true }); // as Evolu's worker answers: the next job can't end within the start's
    expect(store.state.views.length).toBeGreaterThan(0);
    expect(store.state.counts).toEqual({});
    expect(store.header.value?.count).toEqual(['0 tasks']); // the list's own count meanwhile
    await store.testing.idle();
    expect(Object.keys(store.state.counts).length).toBeGreaterThan(0);
  });

  it("[TREE-09] the start's repairs still say what they repaired, in the job after it (review F6 of b574631)", async () => {
    const core = createTestCore(); // no store listens to it: its loop waits for a start
    await seedFixture(core.storage);
    const [a, b] = (await storedRows(core, 'task')).filter((r) => r.isDeleted !== 1).map((r) => String(r.id));
    await writtenElsewhere(core, [
      { table: 'task', id: a!, values: { parent_id: b! } },
      { table: 'task', id: b!, values: { parent_id: a! } },
    ]); // a loop, as two devices' moves can make
    const again = await createTestStore({
      storage: core.storage,
      newAccount: true,
      device: core.ctx.device,
      clock: core.ctx.clock,
    });
    await again.store.testing.idle();
    expect(again.store.state.toast?.message).toMatch(/^Moved “.*” to the top level/);
  });
});
