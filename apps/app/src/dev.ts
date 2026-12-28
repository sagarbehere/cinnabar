// Development and end-to-end test hooks (dev builds only): ?today=YYYY-MM-DD fixes the date,
// ?seed=fixture|large fills an empty database through core (ADR 050), ?linger, ?dblclick and ?lostGrace shorten waits, and
// `window.__reads` lets end-to-end tests read what was stored through core (ADR 049), outside the jobs' measure (ADR 186).
import {
  clockOnDay,
  createContext,
  exportData,
  loadSchema,
  ownValues,
  queryTasks,
  systemClock,
  type Clock,
  type CoreContext,
  type ExportFile,
} from '@cinnabar/core';
import type { StorageAdapter } from '@cinnabar/storage';
import type { StorageFault } from '@cinnabar/storage/adapter';
import { CEILING_LOG, DEV_HOOK_FAULT } from './fault-log';
import { consoleOnly } from './errors';
import { JOB_CEILINGS, jobCosts } from './job-ceilings';
import type { JobListener } from './job-measure';
import type { Runner } from './runner';
import type { AppStore } from './store';

/**
 * Every hook a dev build puts on `window` for end-to-end tests (R-107): the app sets each through
 * `devWindow()`, and the tests read them through `withHooks` (`tests/e2e/support/hooks.ts`), so both sides
 * share this one shape and neither declares it by a cast of its own.
 */
export interface DevHooks {
  /**
   * The store (App.vue): its rows, and what only tests read (`testing`: the queue's `idle()`, …). Not its core: its storage is
   * measured, so a test's own read through it, made while a job runs, would be charged to that job (ADR 186); a test reads
   * and writes through `__reads`.
   */
  __cinnabar: Omit<AppStore, 'testing'> & { testing: Omit<AppStore['testing'], 'core'> };
  /** Raises (or clears) a storage fault ([UI-73]). */
  __fault: (kind: StorageFault['kind'] | null) => void;
  /** Holds the serial queue until `__releaseQueue` (ADR 055). */
  __holdQueue: () => Promise<void>;
  __releaseQueue: () => void;
  /**
   * Reads through core (ADR 049), and the storage as it was opened for what a helper writes as another device would: both
   * outside the jobs' measure, so the test's own queries are no job's cost (ADR 186).
   */
  __reads: {
    storage: StorageAdapter;
    storedTask: (title: string) => Promise<StoredTask | null>;
    /** Every synced table as an export holds it ([EXP-01]): what two devices that have synced must agree on (ADR 156). */
    synced: () => Promise<ExportFile['tables']>;
  };
}

/** `window`, as the dev hooks are set on it. */
const devWindow = (): Partial<DevHooks> => window as unknown as Partial<DevHooks>;

/** `window.__cinnabar`: the store, for the end-to-end helpers (dev builds only). */
export function exposeStore(store: AppStore): void {
  if (import.meta.env.DEV) devWindow().__cinnabar = store;
}

export function devClock(): Clock {
  const today = import.meta.env.DEV ? new URLSearchParams(location.search).get('today') : null;
  if (!today) return systemClock;
  return clockOnDay(today); // now is that day at the current time of day (ADR 073)
}

/**
 * Shorter waits for tests: `?linger=1500`, the countdowns of tasks that leave a view ([UI-17]);
 * `?dblclick=100`, the wait for a second click ([UI-55], [UI-69]); `?lostGrace=500`, how long a lost connection reads
 * as syncing ([UI-76]); `?eraseWait=500`, how long an erase waits for the old database to be let go ([CMD-53]).
 */
export function devTimings(): {
  lingerMs?: number;
  doubleClickMs?: number;
  lostGraceMs?: number;
  eraseWaitMs?: number;
} {
  const of = (name: string) => (import.meta.env.DEV ? Number(new URLSearchParams(location.search).get(name)) : 0);
  const linger = of('linger');
  const dblclick = of('dblclick');
  const lostGrace = of('lostGrace');
  const eraseWait = of('eraseWait');
  return {
    ...(linger > 0 ? { lingerMs: linger } : {}),
    ...(dblclick > 0 ? { doubleClickMs: dblclick } : {}),
    ...(lostGrace > 0 ? { lostGraceMs: lostGrace } : {}),
    ...(eraseWait > 0 ? { eraseWaitMs: eraseWait } : {}),
  };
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
  devWindow().__fault = (kind) => onFault(kind ? { kind, detail: DEV_HOOK_FAULT } : null);
}

/**
 * `window.__holdQueue()` holds the serial queue (ADR 053) until `window.__releaseQueue()`, as a slow
 * write would, so an end-to-end test can queue input behind it (ADR 055). It resolves once the hold is
 * in effect: the held job waits its turn behind what is already queued, and only then can it be
 * released (the flaky [UI-72] test, 2026-10-12). Dev builds only.
 */
export function exposeQueueHold(post: Runner['post']): void {
  if (!import.meta.env.DEV) return;
  const w = devWindow();
  w.__holdQueue = () =>
    new Promise<void>((held) => {
      post(
        () =>
          new Promise<void>((release) => {
            w.__releaseQueue = release;
            held();
          }),
        'Held by a test',
      );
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
  /** [DATA-45] Each date's own time of day (`HH:MM`), or null. */
  times: { do: unknown; due: unknown; deadline: unknown };
}

/**
 * [ADR 049] End-to-end tests read what was stored through core's reads, as the app reads it, not
 * through SQL (dev builds only): `window.__reads.storedTask(title)`, `window.__reads.synced()`. They read `storage`, the
 * storage as opened, never the store's measured one: a test's poll made while a job runs isn't that job's (ADR 186).
 */
export function exposeTestReads(storage: StorageAdapter, storeCore: CoreContext): void {
  if (!import.meta.env.DEV) return;
  const core = createContext({ storage, device: storeCore.device, clock: storeCore.clock });
  const storedTask = async (title: string): Promise<StoredTask | null> => {
    const schema = await loadSchema(core);
    const rows = (await queryTasks(core, schema)).filter((r) => r.title === title);
    // arch-exception(hand-quoted-title): a developer's error names the test's task in full, to find it
    if (rows.length > 1) throw new Error(`${rows.length} live tasks titled “${title}”`);
    const r = rows[0];
    if (!r) return null;
    const own = ownValues(r, schema);
    const times = { do: own.do_time ?? null, due: own.due_time ?? null, deadline: own.deadline_time ?? null };
    return {
      do: own.do_date ?? null,
      due: own.due_date ?? null,
      deadline: own.deadline ?? null,
      someday: own.someday ?? null,
      tags: own.tags,
      props: own.props,
      times,
    };
  };
  devWindow().__reads = { storage, storedTask, synced: async () => (await exportData(core)).tables };
}

/** Elements with a list row's role in `nodes`, themselves or inside them: the rows a change drew. */
function rowsIn(nodes: NodeList): number {
  let n = 0;
  for (const node of nodes) {
    if (!(node instanceof Element)) continue;
    if (node.matches('[role=treeitem]')) n += 1;
    n += node.querySelectorAll('[role=treeitem]').length;
  }
  return n;
}

/**
 * ADR 186 decision 2 (dev builds only): list rows counted as the page draws them, and the measure's listener that writes
 * a job over `JOB_CEILINGS` to the console (`CEILING_LOG`), where the end-to-end fixture fails the test on it; its
 * queries are the measure's count (ADR 226). A production build gets no listener.
 */
export function jobCeilings(frame: (then: () => void) => void): { jobCosts?: JobListener } {
  if (!import.meta.env.DEV) return {};
  const costs = jobCosts({
    ceilings: JOB_CEILINGS,
    frame,
    over: (name, cost) => consoleOnly(CEILING_LOG, name, JSON.stringify(cost)),
  });
  new MutationObserver((changes) => changes.forEach((c) => costs.drew(rowsIn(c.addedNodes)))).observe(document.body, {
    childList: true,
    subtree: true,
  });
  return { jobCosts: costs.listener };
}
