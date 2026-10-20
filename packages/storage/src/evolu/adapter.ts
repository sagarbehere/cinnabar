// A StorageAdapter on Evolu (ADR 004, ADR 014). Platform-independent: it takes an Evolu instance
// created by the platform's entry point (web: ./web.ts; Node: Phase 4).
import * as Evolu from '@evolu/common';
import { kyselySql } from '@evolu/common';
import type { Evolu as EvoluInstance } from '@evolu/common/local-first';
import { StorageWriteError, type MutationOp, type MutationResult, type Row, type SqlQuery, type StorageAdapter } from '../adapter';
import type { LocalState } from '../local-state';
import { checkMutation, STORAGE_FACTS } from '../schema';
import type { ErrorStore } from './faults';
import { EVOLU_SCHEMA, type EvoluSchema } from './schema';
import { splitAtPlaceholders } from './sql-parts';

const createQuery = Evolu.createQueryBuilder(EVOLU_SCHEMA);
const randomBytes = Evolu.createRandomBytes();

/** [SYNC-15] The device's relay as an Evolu transport, naming the account's owner id, by which a relay admits it ([SYNC-20]). */
export const evoluTransport = (relay: string, ownerId: Evolu.OwnerId): Evolu.OwnerWebSocketTransport =>
  Evolu.createOwnerWebSocketTransport({ url: relay, ownerId });

/** Our SQL (with `?` placeholders) as an Evolu query: a Kysely subquery with bound values. */
export function toEvoluQuery(q: SqlQuery) {
  const parts = splitAtPlaceholders(q.sql);
  if (parts.length - 1 !== q.params.length) {
    // arch-exception(hand-written-plural): a developer's error in storage, which can't import core's plural().
    throw new Error(`Query has ${parts.length - 1} placeholders but ${q.params.length} values.`);
  }
  const pieces = parts.flatMap((part, i) => (i < q.params.length ? [kyselySql.raw(part), kyselySql.val(q.params[i])] : [kyselySql.raw(part)]));
  // Kysely doesn't parenthesize a raw subquery, so wrap it.
  const body = kyselySql.join([kyselySql.raw('('), ...pieces, kyselySql.raw(')')], kyselySql.raw(''));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the subquery's columns are only known at run time
  return createQuery((db) => (db as any).selectFrom(body.as('q')).selectAll());
}

export interface EvoluStorage {
  adapter: StorageAdapter;
  localState: LocalState;
}

/** The count of changes applied, for `onChange` (ADR 057). */
const changeCounter = toEvoluQuery({ sql: 'SELECT max(rowid) AS n FROM evolu_history', params: [] });

/**
 * ADR 052 (Q72, R-141): the writes waiting for Evolu's completion. Evolu drops a write's callback when it can't
 * store it, so each would wait for ever; an error Evolu reports while they wait rejects them all with
 * `StorageWriteError` (it may or may not have been stored).
 */
function pendingWrites(errors: ErrorStore) {
  const waiting = new Set<(error: StorageWriteError) => void>();
  errors.subscribe(() => {
    const error = errors.get();
    if (!error) return;
    for (const reject of waiting) reject(new StorageWriteError(error));
    waiting.clear();
  });
  /** A write's promise: `issue` gets the callback that resolves it, and the write is rejected on an error meanwhile. */
  return <T>(issue: (done: (value: T) => void) => void): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      waiting.add(reject);
      issue((value) => {
        waiting.delete(reject);
        resolve(value);
      });
    });
}

export function createEvoluStorage(evolu: EvoluInstance<EvoluSchema>, errors: ErrorStore): EvoluStorage {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- values are validated by core before they get here
  const e = evolu as any;
  const written = pendingWrites(errors);
  const query = async <R extends Row>(q: SqlQuery): Promise<R[]> => [...(await evolu.loadQuery(toEvoluQuery(q)))] as unknown as R[];

  const adapter: StorageAdapter = {
    createId: () => Evolu.createId({ randomBytes }),
    idFromString: (key) => Evolu.createIdFromString(key),
    query,
    ...STORAGE_FACTS,
    onChange: (listener) => {
      // [SYNC-03] ADR 057: every change Evolu applies, made here or received, adds a row to its
      // history, which it never deletes from, so the largest rowid only grows, whatever the change's
      // timestamp. Its subscribers run before a local write's onComplete, so before `mutate` resolves.
      // The first count read (loaded here, before any later write is answered) is the baseline.
      let last: unknown;
      const unsubscribe = evolu.subscribeQuery(changeCounter)(() => {
        const n = evolu.getQueryRows(changeCounter)[0]?.n;
        if (n === last) return;
        const first = last === undefined;
        last = n;
        if (!first) listener();
      });
      // A count that can't be read is taken as a change: the refresh that follows reports the error.
      evolu.loadQuery(changeCounter).then((rows) => (last ??= rows[0]?.n), () => listener());
      return unsubscribe;
    },
    // All ops are issued in one microtask, which Evolu applies as one batch ([SYNC-02]).
    mutate: async (ops: readonly MutationOp[]) => {
      if (ops.length === 0) return { ids: [] };
      // Every op is checked before any is issued, so a refused op leaves nothing half-written ([SYNC-02]).
      checkMutation(ops);
      const ids: string[] = [];
      return written<MutationResult>((done) => {
        ops.forEach((op, i) => {
          const options = i === ops.length - 1 ? { onComplete: () => done({ ids }) } : undefined;
          if (op.type === 'update') {
            e.update(op.table, { ...op.values, id: op.id }, options);
            ids.push(op.id);
          } else {
            const id = op.type === 'upsert' ? op.id : ((op.values.id as string | undefined) ?? adapter.createId());
            e.upsert(op.table, { ...op.values, id }, options);
            ids.push(id);
          }
        });
      });
    },
  };

  const localState: LocalState = {
    get: async <T>(key: string) => {
      const [row] = await query<{ value: string | null }>({ sql: 'SELECT value FROM _ui WHERE id = ? AND isDeleted IS NOT 1', params: [Evolu.createIdFromString(`ui:${key}`)] });
      return row?.value == null ? undefined : (JSON.parse(row.value) as T);
    },
    set: (key, value) =>
      written<void>((done) => e.upsert('_ui', { id: Evolu.createIdFromString(`ui:${key}`), value: JSON.stringify(value) }, { onComplete: () => done() })),
  };

  return { adapter, localState };
}
