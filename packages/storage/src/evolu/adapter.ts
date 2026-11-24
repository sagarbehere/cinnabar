// A StorageAdapter on Evolu (ADR 004, ADR 014). Platform-independent: it takes an Evolu instance
// created by the platform's entry point (web: ./web.ts; Node: ./node.ts, the agent's in Phase 8).
import * as Evolu from '@evolu/common';
import { kyselySql } from '@evolu/common';
import type { Evolu as EvoluInstance } from '@evolu/common/local-first';
import { StorageWriteError, type MutationOp, type Row, type SqlQuery, type StorageAdapter } from '../adapter';
import type { LocalState } from '../local-state';
import { checkMutation, STORAGE_FACTS } from '../schema';
import type { ErrorStore } from './faults';
import { EVOLU_SCHEMA, type EvoluSchema } from './schema';
import { keptCopy } from './kept-copy';
import { splitAtPlaceholders } from './sql-parts';

const createQuery = Evolu.createQueryBuilder(EVOLU_SCHEMA);
const randomBytes = Evolu.createRandomBytes();

/**
 * [SYNC-15] The device's relay as an Evolu transport, naming the account's owner id, by which a relay admits it ([SYNC-20]).
 * Evolu 8.26 takes a relay URL in its canonical spelling (`RelayUrlFromString`: "wss://host" is "wss://host/"); core's
 * reader passes only an address Evolu's rule takes (`relayProblem`: no query, fragment or user, and the engine's host, port and path rule, `engineTakes`).
 */
export const evoluTransport = (relay: string, ownerId: Evolu.OwnerId): Evolu.OwnerWebSocketTransport =>
  Evolu.createOwnerWebSocketTransport({ url: Evolu.RelayUrlFromString.orThrow(relay), ownerId });

/** Our SQL (with `?` placeholders) as an Evolu query: a Kysely subquery with bound values. */
export function toEvoluQuery(q: SqlQuery) {
  const parts = splitAtPlaceholders(q.sql);
  if (parts.length - 1 !== q.params.length) {
    // arch-exception(hand-written-plural): a developer's error in storage, which can't import core's plural().
    throw new Error(`Query has ${parts.length - 1} placeholders but ${q.params.length} values.`);
  }
  const pieces = parts.flatMap((part, i) =>
    i < q.params.length ? [kyselySql.raw(part), kyselySql.val(q.params[i])] : [kyselySql.raw(part)],
  );
  // Kysely doesn't parenthesize a raw subquery, so wrap it.
  const body = kyselySql.join([kyselySql.raw('('), ...pieces, kyselySql.raw(')')], kyselySql.raw(''));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the subquery's columns are only known at run time
  return createQuery((db) => (db as any).selectFrom(body.as('q')).selectAll());
}

export interface EvoluStorage {
  adapter: StorageAdapter;
  localState: LocalState;
  /**
   * [UI-113] ADR 223's second amendment: a query that reads nothing, through the same queue as every other, answered with
   * the instant (milliseconds since the epoch) the database worker ran it, by the worker's clock: how long a read waits
   * before it runs, measured.
   */
  ping: () => Promise<number>;
}

/** What `createEvoluStorage` makes: the storage, and how to stop listening to the window's stores (`WriteHealth`) once the database closes. */
export type EvoluStorageMade = EvoluStorage & { stopListening: () => void };

/** The count of changes applied, for `onChange` (ADR 057). */
const changeCounter = toEvoluQuery({ sql: 'SELECT max(rowid) AS n FROM evolu_history', params: [] });
/** What this device keeps, for `LocalState.onChange` (ADR 167): local-only rows keep no history, so the counter never sees them. */
const keptValues = toEvoluQuery({ sql: 'SELECT id, value, isDeleted FROM _ui ORDER BY id', params: [] });

/** What the adapter reads of Evolu's health (`openEvolu`): its error store, and whether this database is refused. */
export interface WriteHealth {
  errors: ErrorStore;
  /** The refusal's error while Evolu refuses this database (it then answers nothing), else null; and its changes. */
  refusal: ErrorStore;
}

/**
 * ADR 052 (Q72, R-141): the writes waiting for Evolu's completion. Evolu drops a write's callback when it can't
 * store it, and tells only the tab, by its error store, which takes errors of every kind (a sync's, another tab's).
 * So an error doesn't reject a write by itself: a barrier read follows it through Evolu's queue, and the writes
 * issued before the error that are still waiting when the barrier is answered failed. A database Evolu refuses
 * answers nothing more: its writes are rejected at once, waiting or new. Each with `StorageWriteError`: it may or
 * may not have been stored.
 */
function pendingWrites(health: WriteHealth, barrier: () => Promise<unknown>) {
  const waiting = new Set<(error: StorageWriteError) => void>();
  const rejectAll = (of: Iterable<(error: StorageWriteError) => void>, cause: unknown) => {
    for (const reject of of) if (waiting.delete(reject)) reject(new StorageWriteError(cause));
  };
  const stops = [
    health.errors.subscribe(() => {
      const error = health.errors.get();
      if (!error || waiting.size === 0) return;
      const before = [...waiting];
      const settled = () => rejectAll(before, health.errors.get() ?? error); // the latest: the write's own, if it came since
      barrier().then(settled, settled);
    }),
    health.refusal.subscribe(() => {
      const refused = health.refusal.get();
      if (refused) rejectAll([...waiting], refused);
    }),
  ];
  /** A write's promise: `issue` gets the callback that resolves it; it is rejected as above. */
  const written = <T>(issue: (done: (value: T) => void) => void): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const refused = health.refusal.get();
      if (refused) return reject(new StorageWriteError(refused));
      waiting.add(reject);
      try {
        issue((value) => {
          waiting.delete(reject);
          resolve(value);
        });
      } catch (err) {
        waiting.delete(reject);
        throw err;
      }
    });
  return { written, stopListening: () => stops.forEach((stop) => stop()) };
}

/**
 * Calls `listener` whenever what `seen` makes of `query`'s rows changes (ADR 057, ADR 167). The first rows read
 * (loaded here, before any later write is answered) are the baseline; rows that can't be read are taken as a
 * change, so what follows reports the error. Returns how to stop.
 */
function watchRows(
  evolu: EvoluInstance<EvoluSchema>,
  query: ReturnType<typeof toEvoluQuery>,
  seen: (rows: readonly Row[]) => unknown,
  listener: () => void,
): () => void {
  const unread = Symbol('unread');
  let last: unknown = unread;
  const unsubscribe = evolu.subscribeQuery(query)(() => {
    const now = seen(evolu.getQueryRows(query) as unknown as readonly Row[]);
    if (now === last) return;
    const first = last === unread;
    last = now;
    if (!first) listener();
  });
  evolu.loadQuery(query).then(
    (rows) => void (last === unread && (last = seen(rows as unknown as readonly Row[]))),
    () => listener(),
  );
  return unsubscribe;
}

/**
 * The storage on `evolu`: its adapter, and what this device keeps (`localState`), whose writes and read-change-writes
 * take `locks`' lock named for the database (ADR 167, R-304), which every window of it on the device shares.
 */
export function createEvoluStorage(
  evolu: EvoluInstance<EvoluSchema>,
  health: WriteHealth,
  locks: Pick<Evolu.LockManagerDep['lockManager'], 'request'>,
  o: { oneWindow: boolean } = { oneWindow: false },
): EvoluStorageMade {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- values are validated by core before they get here
  const e = evolu as any;
  // A read through the same queue as the writes, answered after every write issued before it; a query of its own
  // each time, so Evolu answers it afresh rather than from a load it already has.
  let barriers = 0;
  const barrier = () => evolu.loadQuery(toEvoluQuery({ sql: 'SELECT ? AS n', params: [++barriers] }));
  const { written, stopListening } = pendingWrites(health, barrier);
  const query = async <R extends Row>(q: SqlQuery): Promise<R[]> =>
    [...(await evolu.loadQuery(toEvoluQuery(q)))] as unknown as R[];

  const adapter: StorageAdapter = {
    createId: () => Evolu.createId({ randomBytes }),
    idFromString: (key) => Evolu.createIdFromString(key),
    query,
    ...STORAGE_FACTS,
    // [SYNC-03] ADR 057: every change Evolu applies, made here or received, adds a row to its history, which it never
    // deletes from, so the largest rowid only grows, whatever the change's timestamp. Its subscribers run before a
    // local write's onComplete, so before `mutate` resolves.
    onChange: (listener) => watchRows(evolu, changeCounter, (rows) => rows[0]?.n, listener),
    // All ops are issued in one microtask, which Evolu applies as one batch ([SYNC-02]).
    mutate: async (ops: readonly MutationOp[]) => {
      if (ops.length === 0) return;
      // Every op is checked before any is issued, so a refused op leaves nothing half-written ([SYNC-02]).
      checkMutation(ops);
      return written<void>((done) => {
        ops.forEach((op, i) => {
          const options = i === ops.length - 1 ? { onComplete: () => done() } : undefined;
          if (op.type === 'update') e.update(op.table, { ...op.values, id: op.id }, options);
          else e.upsert(op.table, { ...op.values, id: op.id }, options);
        });
      });
    },
  };

  const copy = keptCopy(evolu, keptValues);
  const localState = keptState({
    name: evolu.name,
    copy,
    query,
    locks,
    oneWindow: o.oneWindow,
    write: (id, value) => written<void>((done) => e.upsert('_ui', { id, value }, { onComplete: () => done() })),
  });

  // Each ping a query of its own, as Evolu answers a repeated one from its last load without running it.
  let pings = 0;
  const ping = async (): Promise<number> => {
    const [row] = await query<{ t: number }>({
      sql: "SELECT unixepoch('subsec') * 1000 AS t, ? AS n",
      params: [++pings],
    });
    return Number(row?.t);
  };
  return {
    adapter,
    localState,
    ping,
    stopListening: () => {
      copy.stop();
      stopListening();
    },
  };
}

/**
 * [DATA-13] What the device keeps, on Evolu. ADR 230: a kept value is read from the copy in memory; but under the windows'
 * lock where the app may have several windows, from the database, a query of its own each time, as the barrier's: Evolu
 * answers a query it loaded before from that load until this window writes or hears another's, and another window's
 * write is heard after its lock is let go, so a read under the lock would see the value from before it (R-304).
 */
function keptState(d: {
  name: string;
  copy: ReturnType<typeof keptCopy>;
  query: <R extends Row>(q: SqlQuery) => Promise<R[]>;
  locks: Pick<Evolu.LockManagerDep['lockManager'], 'request'>;
  oneWindow: boolean;
  /** Writes the row `id`'s value, JSON text, resolving once stored. */
  write: (id: string, value: string) => Promise<void>;
}): LocalState {
  let held = 0;
  let reads = 0;
  const stored = async (id: string): Promise<unknown> => {
    if (held === 0 || d.oneWindow) return d.copy.get(id);
    const [row] = await d.query<{ value: string | null }>({
      sql: 'SELECT value FROM _ui WHERE id = ? AND isDeleted IS NOT 1 AND ? > 0',
      params: [id, ++reads],
    });
    return row?.value;
  };
  return {
    get: async (key) => {
      const value = await stored(Evolu.createIdFromString(`ui:${key}`));
      return value == null ? undefined : (JSON.parse(value as string) as unknown);
    },
    set: (key, value) => d.write(Evolu.createIdFromString(`ui:${key}`), JSON.stringify(value)),
    // ADR 167: after any window's write Evolu answers every window's subscribed queries afresh; the rows say whether a kept value changed.
    onChange: d.copy.onChange,
    oneAtATime: (job) =>
      d.locks.request(`${d.name}:local-state`, async () => {
        held++; // a read meanwhile, in this window, reads as under the lock: the database's, where windows may be several
        try {
          return await job();
        } finally {
          held--;
        }
      }),
  };
}
