// The StorageAdapter interface. `core` depends only on this file ([SYNC-01]).
// Implementations: the SQLite adapter (tests, benchmarks) and the Evolu adapter (apps).

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

/** SQL with `?` placeholders and the values to bind, in order. */
export interface SqlQuery {
  sql: string;
  params: readonly unknown[];
}

/** Built-in fields that can be inherited down a branch ([DATA-31], [PROP-17]). */
export const INHERITABLE_FIELDS = ['inbox', 'someday', 'do_date', 'due_date', 'deadline'] as const;
export type InheritableField = (typeof INHERITABLE_FIELDS)[number];

/** What the tasks_v projection needs to know about a custom property. */
export interface PropertyColumn {
  id: string;
  key: string;
  type: string;
  options?: readonly { id: string }[];
  /** [PROP-17] Inherited by subtasks. */
  inherited?: boolean;
}

/** A value written to a column, with its hybrid-logical-clock timestamp (for history and sync). */
export interface ColumnChange {
  table: TableName;
  id: string;
  column: string;
  value: SqlValue;
  /** Sortable timestamp; later wins. */
  ts: string;
}

export type TableName = 'task' | 'task_prop' | 'task_tag' | 'property_def' | 'view' | 'sidebar_group' | 'setting';

export type MutationOp =
  /** Inserts a row; `id` is generated unless given. */
  | { type: 'insert'; table: TableName; values: Row }
  /** Updates the given columns of an existing row. */
  | { type: 'update'; table: TableName; id: string; values: Row }
  /** Inserts the row if it doesn't exist, otherwise updates the given columns. */
  | { type: 'upsert'; table: TableName; id: string; values: Row };

/**
 * A mutation names columns the schema doesn't have, such as a newer version's (ADR 049). Nothing of
 * the mutation was written. `columns` are `table.column`.
 */
export class UnknownColumnError extends Error {
  constructor(readonly columns: readonly string[]) {
    super(`Unknown column ${columns.join(', ')}`);
    this.name = 'UnknownColumnError';
  }
}

/**
 * [UI-73] A storage fault, classified by the adapter so the app never reads the database's own error
 * types (ADR 052): no database to use (`needs-newer-version`, `other-version-open`), an error while
 * running (`runtime`), or a sync error (`sync`, shown by the sync status from Phase 4).
 */
export interface StorageFault {
  kind: 'needs-newer-version' | 'other-version-open' | 'runtime' | 'sync';
  /** The raw error, for the console only. */
  detail: unknown;
}

export interface MutationResult {
  /** The id of each op's row, in op order. */
  ids: string[];
}

export interface StorageAdapter {
  /** A random id in the storage layer's format. */
  createId(): string;
  /** A deterministic id derived from a string ([DATA-21], [DATA-25]). */
  idFromString(key: string): string;
  /** Runs a read-only query. */
  query<R extends Row = Row>(q: SqlQuery): Promise<R[]>;
  /**
   * Runs a query now and again whenever data it may depend on changes, locally or by sync
   * ([SYNC-03]). Returns an unsubscribe function.
   */
  subscribe<R extends Row = Row>(q: SqlQuery, onRows: (rows: R[]) => void): () => void;
  /** Applies all ops in one transaction: all persist or none do ([SYNC-02]). */
  mutate(ops: readonly MutationOp[]): Promise<MutationResult>;
  /**
   * The CTEs defining `tasks_v` for the given properties, to place after `WITH RECURSIVE`
   * ([DATA-14]–[DATA-16]). `inherited`: the built-in fields inherited down a branch ([DATA-31]);
   * properties say it themselves.
   */
  tasksViewSql(properties: readonly PropertyColumn[], inherited?: readonly string[]): string;
  /** Past values of one column, newest first, where the adapter keeps history ([TREE-09]). */
  columnHistory?(table: TableName, id: string, column: string): Promise<ColumnChange[]>;
}

/** Local-only UI state (expanded rows, pane width, last view, theme override). Never synced ([DATA-13]). */
export interface LocalState {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}
