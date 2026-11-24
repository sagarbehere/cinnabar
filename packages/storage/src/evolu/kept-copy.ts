// [DATA-13] ADR 230: what the device keeps (the `_ui` table), held in memory, so reading it never waits on the database.
// The copy is Evolu's rows of the kept values: loaded at the first read or listener, then kept current by Evolu's
// subscription to them, which it answers afresh after any window's write (this window's before that write completes).
// The change listeners are told only after the copy is current, so a read a change prompts sees the change.
import type { Evolu as EvoluInstance } from '@evolu/common/local-first';
import type { Row } from '../adapter';
import type { EvoluSchema } from './schema';

type Query = Parameters<EvoluInstance<EvoluSchema>['loadQuery']>[0];

/** The kept values by their row's id, as stored (JSON text, or null), the deleted ones left out. */
const byId = (rows: readonly Row[]): Map<string, unknown> =>
  new Map(rows.filter((r) => r.isDeleted !== 1).map((r) => [String(r.id), r.value]));

export function keptCopy(
  evolu: Pick<EvoluInstance<EvoluSchema>, 'subscribeQuery' | 'getQueryRows' | 'loadQuery'>,
  query: Query,
) {
  let rows: Map<string, unknown> = new Map();
  /** What the rows were when last taken, to tell a change from Evolu answering the same rows again. */
  let seen: string | null = null;
  const listeners = new Set<() => void>();
  let loading: Promise<void> | null = null;
  let unsubscribe = () => {};

  /** Takes Evolu's rows; a change after the first rows taken tells the listeners, once the copy holds it. */
  const take = (now: readonly Row[]) => {
    const text = JSON.stringify(now);
    if (text === seen) return;
    const first = seen === null;
    seen = text;
    rows = byId(now);
    if (!first) listeners.forEach((l) => l());
  };
  const load = () =>
    (loading ??= (() => {
      unsubscribe = evolu.subscribeQuery(query)(() => take(evolu.getQueryRows(query) as unknown as readonly Row[]));
      return evolu.loadQuery(query).then(
        (now) => void (seen === null && take(now as unknown as readonly Row[])),
        (error: unknown) => {
          loading = null; // the next read loads again, as a read of the database would be tried again
          unsubscribe();
          unsubscribe = () => {}; // Evolu's may be called once: `stop` then has nothing left to stop
          throw error;
        },
      );
    })());

  return {
    /** The value kept under row `id`, as stored (undefined: none), once the copy is loaded. */
    get: async (id: string): Promise<unknown> => {
      await load();
      return rows.get(id);
    },
    /** ADR 167: calls `listener` after a kept value changes, in this window or another, the copy current by then. */
    onChange: (listener: () => void): (() => void) => {
      listeners.add(listener);
      // arch-exception(catch-to-fallback): not a fallback: a load that fails tells the listener, whose own read then meets the failure and reports it
      void load().catch(() => listener());
      return () => void listeners.delete(listener);
    },
    stop: () => unsubscribe(),
  };
}
