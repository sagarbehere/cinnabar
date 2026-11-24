// The one watcher of an Evolu query's rows (ADR 057, ADR 167, ADR 230): the change counter's, which tells the app a
// change happened, and the kept values' copy, which also keeps the rows it takes.
import type { Evolu as EvoluInstance } from '@evolu/common/local-first';
import type { Row } from '../adapter';
import type { EvoluSchema } from './schema';

type Query = Parameters<EvoluInstance<EvoluSchema>['loadQuery']>[0];
type Reads = Pick<EvoluInstance<EvoluSchema>, 'subscribeQuery' | 'getQueryRows' | 'loadQuery'>;

const rowsOf = (rows: unknown) => rows as readonly Row[];

/**
 * Watches `query`'s rows through one subscription to Evolu, which answers it afresh after any write it applies. Each time
 * what `seen` makes of the rows changes, `take` gets them, then, after the first rows taken (the baseline), the listeners
 * are told, so a read a change prompts sees it. `load` subscribes and loads once; a load that fails rejects to whoever
 * waits on it and tells the listeners, and the next `load` loads again.
 */
export function watchRows(
  evolu: Reads,
  query: Query,
  seen: (rows: readonly Row[]) => unknown,
  take: (rows: readonly Row[]) => void = () => {},
) {
  const unread = Symbol('unread');
  let last: unknown = unread;
  const listeners = new Set<() => void>();
  let unsubscribe: (() => void) | null = null;
  let loading: Promise<void> | null = null;

  const answer = (now: readonly Row[]) => {
    const what = seen(now);
    if (what === last) return;
    const first = last === unread;
    last = what;
    take(now);
    if (!first) listeners.forEach((l) => l());
  };
  const load = (): Promise<void> => {
    unsubscribe ??= evolu.subscribeQuery(query)(() => answer(rowsOf(evolu.getQueryRows(query))));
    return (loading ??= evolu.loadQuery(query).then(
      (now) => void (last === unread && answer(rowsOf(now))), // Evolu may have answered the subscription first
      (error: unknown) => {
        loading = null; // the next load is tried again, as a read of the database would be
        throw error;
      },
    ));
  };

  return {
    load,
    /** Calls `listener` after each change to the rows; returns how to stop calling it. */
    onChange: (listener: () => void): (() => void) => {
      listeners.add(listener);
      // arch-exception(catch-to-fallback): not a fallback: a load that fails tells the listener, whose own read then meets the failure and reports it
      void load().catch(() => listener());
      return () => void listeners.delete(listener);
    },
    /** Stops the subscription for good, as the database is closing: a load after it subscribes no more (Evolu's may be stopped only once). */
    stop: () => {
      unsubscribe?.();
      unsubscribe = () => {};
    },
  };
}

/** Calls `listener` whenever what `seen` makes of `query`'s rows changes, through a subscription of its own; returns how to stop. */
export function onRowsChange(
  evolu: Reads,
  query: Query,
  seen: (rows: readonly Row[]) => unknown,
  listener: () => void,
): () => void {
  const watch = watchRows(evolu, query, seen);
  watch.onChange(listener);
  return watch.stop;
}
