// A StorageAdapter on plain SQLite (better-sqlite3), for tests, fixtures and benchmarks. Node only:
// import it from `@cinnabar/storage/sqlite`. Ids match Evolu's format, and writes behave as Evolu's
// were measured to (the contract suite, ADR 049). It doesn't sync: sync tests use Evolu replicas
// (tests/sync).
import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import type { MutationOp, MutationResult, Row, SqlQuery, StorageAdapter, TableName } from './adapter';
import { checkMutation, createTablesSql, STORAGE_COLUMNS } from './schema';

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

  // [SYNC-03] Every write that changes something tells the listeners, before `mutate` resolves (ADR 057).
  const listeners = new Set<() => void>();

  const rowExists = (table: TableName, id: string) => prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) !== undefined;

  /**
   * A new row. Like Evolu (ADR 049): an insert sets createdAt and leaves updatedAt null; a write to a
   * row that isn't there (an update, or a synced change) creates it with no createdAt.
   */
  function insertRow(table: TableName, id: string, values: Row, stamps: { createdAt: string | null; updatedAt: string | null }) {
    const cols = Object.keys(values).filter((c) => c !== 'id');
    prepare(
      `INSERT INTO ${table} (${['id', ...cols, 'createdAt', 'updatedAt'].join(', ')}) VALUES (${['id', ...cols, 'c', 'u'].map(() => '?').join(', ')})`,
    ).run(id, ...cols.map((c) => values[c]), stamps.createdAt, stamps.updatedAt);
  }
  function updateRow(table: TableName, id: string, values: Row, stamp: string) {
    const cols = Object.keys(values).filter((c) => c !== 'id');
    if (cols.length === 0) return;
    prepare(`UPDATE ${table} SET ${[...cols.map((c) => `${c} = ?`), 'updatedAt = ?'].join(', ')} WHERE id = ?`).run(
      ...cols.map((c) => values[c]),
      stamp,
      id,
    );
  }

  const apply = db.transaction((ops: readonly MutationOp[]): string[] => {
    checkMutation(ops);
    return ops.map((op) => {
      const stamp = now();
      const id = op.type === 'insert' ? ((op.values.id as string | undefined) ?? createRandomId()) : op.id;
      const values: Row = { ...op.values };
      delete values.id;
      // Like Evolu (ADR 049): every op is an upsert; only an insert or upsert stamps createdAt.
      if (rowExists(op.table, id)) updateRow(op.table, id, values, stamp);
      else if (op.type === 'update') insertRow(op.table, id, values, { createdAt: null, updatedAt: stamp });
      else insertRow(op.table, id, values, { createdAt: stamp, updatedAt: null });
      return id;
    });
  });

  return {
    db,
    createId: createRandomId,
    idFromString,
    query: async <R extends Row>(q: SqlQuery) => run(q) as R[],
    columns: STORAGE_COLUMNS,
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    mutate: async (ops): Promise<MutationResult> => {
      const ids = apply(ops);
      if (ops.length) for (const listener of [...listeners]) listener();
      return { ids };
    },
    close: () => db.close(),
  };
}
