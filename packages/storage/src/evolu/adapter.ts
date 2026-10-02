// A StorageAdapter on Evolu (ADR 004, ADR 014). Platform-independent: it takes an Evolu instance
// created by the platform's entry point (web: ./web.ts; Node: Phase 4).
import * as Evolu from '@evolu/common';
import { kyselySql } from '@evolu/common';
import type { Evolu as EvoluInstance } from '@evolu/common/local-first';
import type { MutationOp, MutationResult, Row, SqlQuery, StorageAdapter } from '../adapter';
import type { LocalState } from '../local-state';
import { checkColumns } from '../schema';
import { tasksViewCtes } from '../tasks-view';
import { EVOLU_SCHEMA, type EvoluSchema } from './schema';
import { splitAtPlaceholders } from './sql-parts';

const createQuery = Evolu.createQueryBuilder(EVOLU_SCHEMA);
const randomBytes = Evolu.createRandomBytes();

/** A relay URL list becomes Evolu transports. Always explicit: [] means local-only ([SYNC-15]). */
export const evoluTransports = (relays: readonly string[]): { type: 'WebSocket'; url: string }[] =>
  relays.map((url) => ({ type: 'WebSocket', url }));

/** Our SQL (with `?` placeholders) as an Evolu query: a Kysely subquery with bound values. */
export function toEvoluQuery(q: SqlQuery) {
  const parts = splitAtPlaceholders(q.sql);
  if (parts.length - 1 !== q.params.length) {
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

export function createEvoluStorage(evolu: EvoluInstance<EvoluSchema>): EvoluStorage {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- values are validated by core before they get here
  const e = evolu as any;
  const query = async <R extends Row>(q: SqlQuery): Promise<R[]> => [...(await evolu.loadQuery(toEvoluQuery(q)))] as unknown as R[];

  const adapter: StorageAdapter = {
    createId: () => Evolu.createId({ randomBytes }),
    idFromString: (key) => Evolu.createIdFromString(key),
    tasksViewSql: tasksViewCtes,
    query,
    subscribe: <R extends Row>(q: SqlQuery, onRows: (rows: R[]) => void) => {
      const evoluQuery = toEvoluQuery(q);
      const unsubscribe = evolu.subscribeQuery(evoluQuery)(() => onRows([...evolu.getQueryRows(evoluQuery)] as unknown as R[]));
      void evolu.loadQuery(evoluQuery).then((rows) => onRows([...rows] as unknown as R[]));
      return unsubscribe;
    },
    // All ops are issued in one microtask, which Evolu applies as one batch ([SYNC-02]).
    mutate: (ops: readonly MutationOp[]) =>
      new Promise<MutationResult>((resolve, reject) => {
        if (ops.length === 0) return resolve({ ids: [] });
        const ids: string[] = [];
        try {
          // Every op is checked before any is issued, so a refused op leaves nothing half-written ([SYNC-02]).
          for (const op of ops) checkColumns(op.table, op.values);
          ops.forEach((op, i) => {
            const options = i === ops.length - 1 ? { onComplete: () => resolve({ ids }) } : undefined;
            if (op.type === 'update') {
              e.update(op.table, { ...op.values, id: op.id }, options);
              ids.push(op.id);
            } else {
              const id = op.type === 'upsert' ? op.id : ((op.values.id as string | undefined) ?? adapter.createId());
              e.upsert(op.table, { ...op.values, id }, options);
              ids.push(id);
            }
          });
        } catch (err) {
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }),
  };

  const localState: LocalState = {
    get: async <T>(key: string) => {
      const [row] = await query<{ value: string | null }>({ sql: 'SELECT value FROM _ui WHERE id = ? AND isDeleted IS NOT 1', params: [Evolu.createIdFromString(`ui:${key}`)] });
      return row?.value == null ? undefined : (JSON.parse(row.value) as T);
    },
    set: (key, value) =>
      new Promise((resolve) => {
        e.upsert('_ui', { id: Evolu.createIdFromString(`ui:${key}`), value: JSON.stringify(value) }, { onComplete: () => resolve() });
      }),
  };

  return { adapter, localState };
}
