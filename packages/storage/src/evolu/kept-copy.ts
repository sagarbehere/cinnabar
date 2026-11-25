// [DATA-13] ADR 230: what the device keeps (the `_ui` table), held in memory, so reading it never waits on the database.
// The copy is Evolu's rows of the kept values, taken by the one watcher of a query's rows (`watchRows`): loaded at the
// first read or listener, then kept current by Evolu's subscription to them, which it answers afresh after any window's
// write (this window's before that write completes). The change listeners are told only after the copy is current, so
// a read a change prompts sees the change.
import type { Row } from '../adapter';
import { watchRows } from './watch-rows';

/** The kept values by their row's id, as stored (JSON text, or null), the deleted ones left out. */
const byId = (rows: readonly Row[]): Map<string, unknown> =>
  new Map(rows.filter((r) => r.isDeleted !== 1).map((r) => [String(r.id), r.value]));

/**
 * [DATA-13] A kept value's stored text, read: undefined when there is none, or when it isn't JSON (a damaged row, or one
 * a later version wrote another way), as a kept value that doesn't read is unset to every reader (§4 rule 3).
 */
export function keptValue(text: unknown): unknown {
  if (typeof text !== 'string') return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    // arch-exception(catch-to-fallback): JSON has no parse that answers instead of throwing; text that doesn't read is unset, as every kept value's reader treats one it refuses. Core's `parsedJson` does the same for core; storage sits below core and can't import it
    return undefined;
  }
}

type Watched = Parameters<typeof watchRows>;

export function keptCopy(evolu: Watched[0], query: Watched[1]) {
  let rows: Map<string, unknown> = new Map();
  // the rows' text tells a change from Evolu answering the same rows again
  const watch = watchRows(
    evolu,
    query,
    (now) => JSON.stringify(now),
    (now) => void (rows = byId(now)),
  );
  return {
    /** The value kept under row `id`, as stored (undefined: none), once the copy is loaded. */
    get: async (id: string): Promise<unknown> => {
      await watch.load();
      return rows.get(id);
    },
    /** ADR 167: calls `listener` after a kept value changes, in this window or another, the copy current by then. */
    onChange: watch.onChange,
    stop: watch.stop,
  };
}
