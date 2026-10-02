// Development and end-to-end test hooks (dev builds only): ?today=YYYY-MM-DD fixes the date and
// ?seed=fixture loads the canonical fixture dataset into an empty database.
import { loadSchema, queryTasks, systemClock, type Clock, type CoreContext } from '@cinnabar/core';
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

/** A task's own stored fields, as an end-to-end test checks them after an edit. */
export interface StoredTask {
  do: unknown;
  due: unknown;
  deadline: unknown;
  someday: unknown;
  tags: unknown;
  /** Property values set on the task itself, by key. */
  props: Record<string, unknown>;
}

/**
 * [ADR 049] End-to-end tests read what was stored through core's reads, as the app reads it, not
 * through SQL (dev builds only): `window.__reads.storedTask(title)`.
 */
export function exposeTestReads(core: CoreContext): void {
  if (!import.meta.env.DEV) return;
  const storedTask = async (title: string): Promise<StoredTask | null> => {
    const schema = await loadSchema(core);
    const rows = (await queryTasks(core, schema)).filter((r) => r.title === title);
    if (rows.length > 1) throw new Error(`${rows.length} live tasks titled “${title}”`);
    const r = rows[0];
    if (!r) return null;
    const own = (key: string) => r[`${key}__own`] ?? null;
    const props = Object.fromEntries(schema.properties.map((p) => [p.key, own(p.key)]).filter(([, v]) => v !== null));
    return { do: own('do_date'), due: own('due_date'), deadline: own('deadline'), someday: own('someday'), tags: r.tags, props };
  };
  (window as unknown as { __reads: { storedTask: typeof storedTask } }).__reads = { storedTask };
}
