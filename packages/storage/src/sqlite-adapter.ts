// A StorageAdapter on plain SQLite (better-sqlite3), for tests, fixtures and benchmarks. Node only:
// import it from `@cinnabar/storage/sqlite`. Ids match Evolu's format, and writes behave as Evolu's
// were measured to (the contract suite, ADR 049). It doesn't sync: sync tests use Evolu replicas
// (tests/sync).
import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import {
  isLocalMutation,
  type LocalMutation,
  type LocalTableName,
  type MutationOp,
  type Row,
  type SqlQuery,
  type SqlValue,
  type StorageAdapter,
  type TableName,
} from './adapter';
import { checkMutation, createTablesSql, newerDataOf, SCHEMA_QUARANTINE, STORAGE_FACTS } from './schema';

const base64Url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

/** Evolu's `createId`: 16 random bytes, base64url. */
const createRandomId = () => base64Url(randomBytes(16));
/** Evolu's `createIdFromString`: the first 16 bytes of SHA-256, base64url. */
const idFromString = (key: string) => base64Url(createHash('sha256').update(key, 'utf8').digest().subarray(0, 16));

export interface SqliteAdapterOptions {
  /** Defaults to a fresh in-memory database. */
  db?: Database.Database;
  /** Clock for createdAt/updatedAt. Defaults to the real time. */
  now?: () => string;
}

export interface SqliteAdapter extends StorageAdapter {
  readonly db: Database.Database;
  /**
   * Tests: a change a newer version's device sent, of a table or column this schema doesn't know, set aside as Evolu
   * sets it aside (`evolu_message_quarantine`, its schema reason), for `newerData` to find.
   */
  receivedFromNewer: (change: { table: string; id: string; column: string; value: SqlValue }) => void;
  close: () => void;
}

/** `db.prepare`, each statement prepared once and kept for the next run of the same SQL. */
function preparedStatements(db: Database.Database): (sql: string) => Database.Statement {
  const statements = new Map<string, Database.Statement>();
  return (sql) => {
    let s = statements.get(sql);
    if (!s) {
      s = db.prepare(sql);
      statements.set(sql, s);
    }
    return s;
  };
}

/** How the stand-in writes one row: whether it is there, a new one, and an update of some of its columns. */
function rowWrites(prepare: (sql: string) => Database.Statement) {
  const rowExists = (table: TableName | LocalTableName, id: string) =>
    prepare(`SELECT 1 FROM ${table} WHERE id = ?`).get(id) !== undefined;

  /**
   * A new row. Like Evolu 8.23 (ADR 049): createdAt is the time of the row's first change, whichever
   * op made it (an update or a synced change too), and updatedAt stays null until its second.
   */
  function insertRow(table: TableName | LocalTableName, id: string, values: Row, createdAt: string) {
    const cols = Object.keys(values).filter((c) => c !== 'id');
    const names = ['id', ...cols, 'createdAt'];
    prepare(`INSERT INTO ${table} (${names.join(', ')}) VALUES (${names.map(() => '?').join(', ')})`).run(
      id,
      ...cols.map((c) => values[c]),
      createdAt,
    );
  }
  function updateRow(table: TableName | LocalTableName, id: string, values: Row, stamp: string) {
    const cols = Object.keys(values).filter((c) => c !== 'id');
    if (cols.length === 0) return;
    prepare(`UPDATE ${table} SET ${[...cols.map((c) => `${c} = ?`), 'updatedAt = ?'].join(', ')} WHERE id = ?`).run(
      ...cols.map((c) => values[c]),
      stamp,
      id,
    );
  }
  return { rowExists, insertRow, updateRow };
}

/**
 * Evolu's own table of changes set aside, in the columns `newerData` reads (ADR 250 decision 11), and how a test adds a
 * newer device's change to it, as Evolu sets one aside on arrival.
 */
function quarantine(db: Database.Database): SqliteAdapter['receivedFromNewer'] {
  db.exec(
    'CREATE TABLE IF NOT EXISTS evolu_message_quarantine ("timestamp" TEXT, "table" TEXT, "id" TEXT, "column" TEXT, "value", "reason" INTEGER, PRIMARY KEY ("timestamp", "table", "id", "column"))',
  );
  const insert = db.prepare(
    'INSERT INTO evolu_message_quarantine ("timestamp", "table", "id", "column", "value", "reason") VALUES (?, ?, ?, ?, ?, ?)',
  );
  let received = 0;
  return (c) => void insert.run(String(++received), c.table, c.id, c.column, c.value, SCHEMA_QUARANTINE);
}

export function createSqliteAdapter(options: SqliteAdapterOptions = {}): SqliteAdapter {
  const db = options.db ?? new Database(':memory:');
  const now = options.now ?? (() => new Date().toISOString());
  db.pragma('journal_mode = WAL');
  db.exec(createTablesSql());

  const prepare = preparedStatements(db);
  const run = (q: SqlQuery): Row[] => prepare(q.sql).all(...(q.params as unknown[])) as Row[];

  // [SYNC-03] Every write that changes something tells the listeners, before `mutate` resolves (ADR 057).
  const listeners = new Set<() => void>();

  const { rowExists, insertRow, updateRow } = rowWrites(prepare);

  const apply = db.transaction((ops: readonly (MutationOp | LocalMutation)[]): void => {
    checkMutation(ops);
    for (const op of ops) {
      const stamp = now();
      const { id } = op;
      // [DATA-13] As Evolu does: a local row's delete removes it, its space reused.
      if (op.type === 'delete') {
        prepare(`DELETE FROM ${op.table} WHERE id = ?`).run(id);
        continue;
      }
      const values: Row = { ...op.values };
      delete values.id;
      // Like Evolu (ADR 049): every op is an upsert.
      if (rowExists(op.table, id)) updateRow(op.table, id, values, stamp);
      else insertRow(op.table, id, values, stamp);
    }
  });

  return {
    db,
    createId: createRandomId,
    idFromString,
    query: async <R extends Row>(q: SqlQuery) => run(q) as R[],
    ...STORAGE_FACTS,
    onChange: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    mutate: async (ops) => {
      apply(ops);
      // [SYNC-03] a write to local tables alone is no data change, as on Evolu (they keep no history)
      if (ops.some((op) => !isLocalMutation(op))) for (const listener of [...listeners]) listener();
    },
    newerData: () => newerDataOf(async (q) => run(q)),
    receivedFromNewer: quarantine(db),
    close: () => db.close(),
  };
}
