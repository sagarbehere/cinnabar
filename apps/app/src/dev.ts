// Development and end-to-end test hooks (dev builds only): ?today=YYYY-MM-DD fixes the date and
// ?seed=fixture loads the canonical fixture dataset into an empty database.
import { systemClock, type Clock } from '@cmtodo/core';
import type { StorageAdapter } from '@cmtodo/storage';

export function devClock(): Clock {
  const today = import.meta.env.DEV ? new URLSearchParams(location.search).get('today') : null;
  if (!today) return systemClock;
  return { now: () => new Date().toISOString(), today: () => today };
}

export async function devSeed(storage: StorageAdapter): Promise<void> {
  if (!import.meta.env.DEV || new URLSearchParams(location.search).get('seed') !== 'fixture') return;
  const [row] = await storage.query<{ n: number }>({ sql: 'SELECT count(*) AS n FROM task', params: [] });
  if (row && row.n > 0) return;
  const { loadFixture } = await import('../../../tests/fixtures/dataset');
  // Evolu row ids must be real ids, so map the fixture's readable ones.
  await loadFixture(storage, (id) => storage.idFromString(`fixture:${id}`));
}
