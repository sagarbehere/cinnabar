import { seedFixture } from '@cinnabar/core/seed';
import { storedRows, writtenElsewhere } from '@cinnabar/core/testing';
import type { StorageAdapter } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

/** The storage, with the SQL of every read it is given kept in `reads`. */
function watchingReads(storage: StorageAdapter): { storage: StorageAdapter; reads: string[] } {
  const reads: string[] = [];
  const watched = new Proxy(storage, {
    get: (target, name, receiver) => (name === 'query'
      ? (q: Parameters<StorageAdapter['query']>[0]) => (reads.push(q.sql), target.query(q))
      : Reflect.get(target, name, receiver)),
  });
  return { storage: watched, reads };
}

describe('the list first (ADR 181)', () => {
  it('[DATA-06] [VIEW-15] a start shows the list before it repairs, and a refresh lays out the view before it counts', async () => {
    const first = await createTestStore();
    await seedFixture(first.core.storage);
    await first.store.idle();
    const [task] = await storedRows(first.core, 'task');
    await writtenElsewhere(first.core, [{ table: 'task', id: String(task!.id), values: { status: 'cancelled' } }]); // only another version writes one

    const { storage, reads } = watchingReads(first.core.storage);
    const again = await createTestStore({ storage, newAccount: false, device: first.core.ctx.device, clock: first.core.ctx.clock });
    await again.store.idle();
    expect((await storedRows(first.core, 'task')).find((r) => r.id === task!.id)?.status).toBe('open'); // repaired, in the job after the start
    const outline = reads.findIndex((sql) => sql.includes('marked AS MATERIALIZED'));
    const repair = reads.findIndex((sql) => sql.startsWith('SELECT id FROM task WHERE') && sql.includes('status'));
    const counts = reads.findIndex((sql) => sql.includes('coalesce(sum('));
    expect(outline).toBeGreaterThanOrEqual(0);
    expect(repair).toBeGreaterThan(outline); // the list's read before the repair's
    expect(counts).toBeGreaterThan(outline); // and before the counts'
  });
});
