// A StorageAdapter on plain SQLite (better-sqlite3), for tests, fixtures and benchmarks. Node only:
// import it from `@cmtodo/storage/sqlite`. It has no sync; ids match Evolu's format.
import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import type { MutationOp, MutationResult, Row, SqlQuery, StorageAdapter } from './adapter';
import { createTablesSql, SCHEMA } from './schema';

const base64Url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

/** Evolu's `createId`: 16 random bytes, base64url. */
export const createRandomId = () => base64Url(randomBytes(16));
/** Evolu's `createIdFromString`: the first 16 bytes of SHA-256, base64url. */
export const idFromString = (key: string) => base64Url(createHash('sha256').update(key, 'utf8').digest().subarray(0, 16));

export interface SqliteAdapterOptions {
  /** Defaults to a fresh in-memory database. */
  db?: Database.Database;
  /** Clock for createdAt/updatedAt. Defaults to the real time. */
  now?: () => string;
}

export interface SqliteAdapter extends StorageAdapter {
  readonly db: Database.Database;
  close(): void;
}

interface Subscription {
  q: SqlQuery;
  onRows: (rows: Row[]) => void;
  last: string;
}

export function createSqliteAdapter(options: SqliteAdapterOptions = {}): SqliteAdapter {
  const db = options.db ?? new Database(':memory:');
  const now = options.now ?? (() => new Date().toISOString());
  db.pragma('journal_mode = WAL');
  db.exec(createTablesSql());

  const statements = new Map<string, Database.Statement>();
  const prepare = (sql: string) => {
    let s = statements.get(sql);
    if (!s) {
      s = db.prepare(sql);
      statements.set(sql, s);
    }
    return s;
  };
  const run = (q: SqlQuery): Row[] => prepare(q.sql).all(...(q.params as unknown[])) as Row[];

  const subscriptions = new Set<Subscription>();
  const notify = () => {
    for (const s of subscriptions) {
      const rows = run(s.q);
      const key = JSON.stringify(rows);
      if (key !== s.last) {
        s.last = key;
        s.onRows(rows);
      }
    }
  };

  const columnsOf = (table: MutationOp['table']) => new Set(Object.keys(SCHEMA[table]));
  const checkColumns = (op: MutationOp) => {
    const allowed = columnsOf(op.table);
    for (const c of Object.keys(op.values)) {
      if (c !== 'id' && c !== 'isDeleted' && !allowed.has(c)) throw new Error(`Unknown column ${op.table}.${c}`);
    }
  };

  const apply = db.transaction((ops: readonly MutationOp[]): string[] => {
    const stamp = now();
    return ops.map((op) => {
      checkColumns(op);
      if (op.type === 'insert') {
        const id = (op.values.id as string | undefined) ?? createRandomId();
        insertRow(op.table, { ...op.values, id }, stamp);
        return id;
      }
      const exists = prepare(`SELECT 1 FROM ${op.table} WHERE id = ?`).get(op.id) !== undefined;
      if (!exists) {
        if (op.type === 'update') throw new Error(`No ${op.table} row with id ${op.id}`);
        insertRow(op.table, { ...op.values, id: op.id }, stamp);
        return op.id;
      }
      const cols = Object.keys(op.values).filter((c) => c !== 'id');
      const sets = [...cols.map((c) => `${c} = ?`), 'updatedAt = ?'];
      prepare(`UPDATE ${op.table} SET ${sets.join(', ')} WHERE id = ?`).run(...cols.map((c) => op.values[c]), stamp, op.id);
      return op.id;
    });
  });

  function insertRow(table: MutationOp['table'], values: Row, stamp: string) {
    const cols = Object.keys(values);
    prepare(
      `INSERT INTO ${table} (${[...cols, 'createdAt', 'updatedAt'].join(', ')}) VALUES (${[...cols, 'c', 'u'].map(() => '?').join(', ')})`,
    ).run(...cols.map((c) => values[c]), stamp, stamp);
  }

  return {
    db,
    createId: createRandomId,
    idFromString,
    query: async <R extends Row>(q: SqlQuery) => run(q) as R[],
    subscribe: <R extends Row>(q: SqlQuery, onRows: (rows: R[]) => void) => {
      const rows = run(q);
      const s: Subscription = { q, onRows: onRows as (rows: Row[]) => void, last: JSON.stringify(rows) };
      subscriptions.add(s);
      queueMicrotask(() => subscriptions.has(s) && onRows(rows as R[]));
      return () => {
        subscriptions.delete(s);
      };
    },
    mutate: async (ops): Promise<MutationResult> => {
      const ids = apply(ops);
      notify();
      return { ids };
    },
    close: () => db.close(),
  };
}
