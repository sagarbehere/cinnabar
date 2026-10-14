// Development and end-to-end test hooks (dev builds only): ?today=YYYY-MM-DD fixes the date,
// ?seed=fixture|large fills an empty database through core (ADR 050), ?linger and ?dblclick shorten waits, and
// `window.__reads` lets end-to-end tests read what was stored through core (ADR 049).
import { clockOnDay, loadSchema, ownValues, queryTasks, systemClock, type Clock, type CoreContext } from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { DEV_HOOK_FAULT } from './fault-log';

export function devClock(): Clock {
  const today = import.meta.env.DEV ? new URLSearchParams(location.search).get('today') : null;
  if (!today) return systemClock;
  return clockOnDay(today); // now is that day at the current time of day (ADR 073)
}

/**
 * Shorter waits for tests: `?linger=1500`, the countdowns of tasks that leave a view ([UI-17]);
 * `?dblclick=100`, the wait for a second click ([UI-55], [UI-69]).
 */
export function devTimings(): { lingerMs?: number; doubleClickMs?: number } {
  const of = (name: string) => (import.meta.env.DEV ? Number(new URLSearchParams(location.search).get(name)) : 0);
  const linger = of('linger');
  const dblclick = of('dblclick');
  return { ...(linger > 0 ? { lingerMs: linger } : {}), ...(dblclick > 0 ? { doubleClickMs: dblclick } : {}) };
}

/** `?seed=fixture` or `?seed=large` fills an empty database, through core (ADR 050). Development builds only. */
export async function devSeed(storage: StorageAdapter): Promise<void> {
  if (!import.meta.env.DEV) return; // before the import, so a production build leaves the seed out
  const seed = new URLSearchParams(location.search).get('seed');
  if (seed !== 'fixture' && seed !== 'large') return;
  const { hasTasks, seedFixture, seedLarge } = await import('@cinnabar/core/seed');
  if (await hasTasks(storage)) return;
  // ~21 ms a task on Evolu in the browser (one transaction each, ADR 050): 600 tasks seed in ~13 s on the Mac.
  if (seed === 'large') await seedLarge(storage, { tasks: 600 });
  else await seedFixture(storage);
}

/** `window.__fault(kind | null)`: raises (or clears) a storage fault, as the database would ([UI-73]). */
export function exposeFaultHook(onFault: (fault: StorageFault | null) => void): void {
  if (!import.meta.env.DEV) return;
  (window as unknown as { __fault: (kind: StorageFault['kind'] | null) => void }).__fault = (kind) =>
    onFault(kind ? { kind, detail: DEV_HOOK_FAULT } : null);
}

/**
 * `window.__holdQueue()` holds the serial queue (ADR 053) until `window.__releaseQueue()`, as a slow
 * write would, so an end-to-end test can queue input behind it (ADR 055). It resolves once the hold is
 * in effect: the held job waits its turn behind what is already queued, and only then can it be
 * released (the flaky [UI-72] test, 2026-10-12). Dev builds only.
 */
export function exposeQueueHold(post: (job: () => Promise<void>, name: string) => void): void {
  if (!import.meta.env.DEV) return;
  const w = window as unknown as { __holdQueue: () => Promise<void>; __releaseQueue: () => void };
  w.__holdQueue = () => new Promise<void>((held) => {
    post(() => new Promise<void>((release) => {
      w.__releaseQueue = release;
      held();
    }), 'Held by a test');
  });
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
    const own = ownValues(r, schema);
    return { do: own.do_date ?? null, due: own.due_date ?? null, deadline: own.deadline ?? null, someday: own.someday ?? null, tags: own.tags, props: own.props };
  };
  (window as unknown as { __reads: { storedTask: typeof storedTask } }).__reads = { storedTask };
}
