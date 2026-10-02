// A StorageAdapter on plain SQLite (better-sqlite3), for tests, fixtures and benchmarks. Node only:
// import it from `@cinnabar/storage/sqlite`. Ids match Evolu's format. Every column write is logged
// with a hybrid-logical-clock timestamp, which gives column history and lets two adapters act as
// syncing replicas in tests (per-column last-writer-wins, like Evolu).
import Database from 'better-sqlite3';
import { createHash, randomBytes } from 'node:crypto';
import type { ColumnChange, MutationOp, MutationResult, Row, SqlQuery, SqlValue, StorageAdapter, TableName } from './adapter';
import { checkColumns, createTablesSql } from './schema';
import { tasksViewCtes } from './tasks-view';

const base64Url = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64url');

/** Evolu's `createId`: 16 random bytes, base64url. */
export const createRandomId = () => base64Url(randomBytes(16));
/** Evolu's `createIdFromString`: the first 16 bytes of SHA-256, base64url. */
export const idFromString = (key: string) => base64Url(createHash('sha256').update(key, 'utf8').digest().subarray(0, 16));

export interface SqliteAdapterOptions {
  /** Defaults to a fresh in-memory database. */
  db?: Database.Database;
  /** Clock for createdAt/updatedAt and change timestamps. Defaults to the real time. */
  now?: () => string;
  /** Replica id used to break timestamp ties. Defaults to a random id. */
  nodeId?: string;
}

export interface SqliteAdapter extends StorageAdapter {
  readonly db: Database.Database;
  columnHistory(table: TableName, id: string, column: string): Promise<ColumnChange[]>;
  /** Every logged column change, oldest first (a replica's full history). */
  exportChanges(): ColumnChange[];
  /** Merges another replica's changes: per column, the latest timestamp wins. */
  importChanges(changes: readonly ColumnChange[]): Promise<void>;
  close(): void;
}

interface Subscription {
  q: SqlQuery;
  onRows: (rows: Row[]) => void;
  last: string;
}

const CHANGES_SQL = `CREATE TABLE IF NOT EXISTS _changes (
  tbl TEXT NOT NULL, row_id TEXT NOT NULL, col TEXT NOT NULL, value, ts TEXT NOT NULL,
  PRIMARY KEY (tbl, row_id, col, ts)
);`;

export function createSqliteAdapter(options: SqliteAdapterOptions = {}): SqliteAdapter {
  const db = options.db ?? new Database(':memory:');
  const now = options.now ?? (() => new Date().toISOString());
  const nodeId = options.nodeId ?? createRandomId().slice(0, 8);
  db.pragma('journal_mode = WAL');
  db.exec(createTablesSql());
  db.exec(CHANGES_SQL);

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

  // Hybrid logical clock: wall time, a counter for same-millisecond writes, and the node id.
  let lastTs = '';
  const nextTs = (): string => {
    const wall = now();
    const [lastWall = '', lastCount = '0'] = lastTs.split('|');
    const count = wall > lastWall ? 0 : Number(lastCount) + 1;
    lastTs = `${wall > lastWall ? wall : lastWall}|${String(count).padStart(6, '0')}|${nodeId}`;
    return lastTs;
  };
  const observe = (ts: string) => {
    if (ts > lastTs) lastTs = ts.split('|').slice(0, 2).join('|') + `|${nodeId}`;
  };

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

  const logChange = (table: TableName, id: string, column: string, value: SqlValue, ts: string) =>
    prepare('INSERT OR IGNORE INTO _changes (tbl, row_id, col, value, ts) VALUES (?, ?, ?, ?, ?)').run(table, id, column, value, ts);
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
    return ops.map((op) => {
      checkColumns(op.table, op.values);
      const ts = nextTs();
      const stamp = ts.split('|')[0] as string;
      const id = op.type === 'insert' ? ((op.values.id as string | undefined) ?? createRandomId()) : op.id;
      const values: Row = { ...op.values };
      delete values.id;
      // Like Evolu (ADR 049): every op is an upsert; only an insert or upsert stamps createdAt.
      if (rowExists(op.table, id)) updateRow(op.table, id, values, stamp);
      else if (op.type === 'update') insertRow(op.table, id, values, { createdAt: null, updatedAt: stamp });
      else insertRow(op.table, id, values, { createdAt: stamp, updatedAt: null });
      for (const [col, value] of Object.entries(values)) logChange(op.table, id, col, value, ts);
      return id;
    });
  });

  const merge = db.transaction((changes: readonly ColumnChange[]) => {
    for (const c of changes) {
      observe(c.ts);
      const latest = prepare('SELECT max(ts) AS ts FROM _changes WHERE tbl = ? AND row_id = ? AND col = ?').get(c.table, c.id, c.column) as {
        ts: string | null;
      };
      logChange(c.table, c.id, c.column, c.value, c.ts);
      if (latest.ts !== null && latest.ts >= c.ts) continue;
      const stamp = c.ts.split('|')[0] as string;
      if (rowExists(c.table, c.id)) updateRow(c.table, c.id, { [c.column]: c.value }, stamp);
      else insertRow(c.table, c.id, { [c.column]: c.value }, { createdAt: null, updatedAt: stamp });
    }
  });

  return {
    db,
    createId: createRandomId,
    idFromString,
    tasksViewSql: tasksViewCtes,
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
    columnHistory: async (table, id, column) =>
      (prepare('SELECT tbl AS "table", row_id AS id, col AS "column", value, ts FROM _changes WHERE tbl = ? AND row_id = ? AND col = ? ORDER BY ts DESC').all(
        table,
        id,
        column,
      ) as ColumnChange[]),
    exportChanges: () =>
      prepare('SELECT tbl AS "table", row_id AS id, col AS "column", value, ts FROM _changes ORDER BY ts').all() as ColumnChange[],
    importChanges: async (changes) => {
      merge(changes);
      notify();
    },
    close: () => db.close(),
  };
}
