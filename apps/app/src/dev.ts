// Development and end-to-end test hooks (dev builds only): ?today=YYYY-MM-DD fixes the date and
// ?seed=fixture loads the canonical fixture dataset into an empty database.
import { systemClock, type Clock } from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';

export function devClock(): Clock {
  const today = import.meta.env.DEV ? new URLSearchParams(location.search).get('today') : null;
  if (!today) return systemClock;
  return { now: () => new Date().toISOString(), today: () => today };
}

/** `?linger=1500`: shorter countdowns for tasks that leave a view ([UI-17]), for tests. */
export function devLinger(): { lingerMs?: number } {
  const ms = import.meta.env.DEV ? Number(new URLSearchParams(location.search).get('linger')) : 0;
  return ms > 0 ? { lingerMs: ms } : {};
}

export async function devSeed(storage: StorageAdapter): Promise<void> {
  const seed = import.meta.env.DEV ? new URLSearchParams(location.search).get('seed') : null;
  if (seed !== 'fixture' && seed !== 'large') return;
  const [row] = await storage.query<{ n: number }>({ sql: 'SELECT count(*) AS n FROM task', params: [] });
  if (row && row.n > 0) return;
  // Evolu row ids must be real ids, so map the fixtures' readable ones.
  const mapId = (id: string) => storage.idFromString(`fixture:${id}`);
  if (seed === 'large') {
    const { loadLargeDataset } = await import('../../../tests/perf/dataset');
    await loadLargeDataset(storage, { tasks: 2000, mapId });
  } else {
    const { loadFixture } = await import('../../../tests/fixtures/dataset');
    await loadFixture(storage, mapId);
  }
}
