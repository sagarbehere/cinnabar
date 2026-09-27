// The StorageAdapter interface. `core` depends only on this file ([SYNC-01]).
// Implementations: the SQLite adapter (tests, benchmarks) and the Evolu adapter (apps).

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

/** SQL with `?` placeholders and the values to bind, in order. */
export interface SqlQuery {
  sql: string;
  params: readonly unknown[];
}

/** What the tasks_v projection needs to know about a custom property. */
export interface PropertyColumn {
  id: string;
  key: string;
  type: string;
  options?: readonly { id: string }[];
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
   * ([DATA-14]–[DATA-16]).
   */
  tasksViewSql(properties: readonly PropertyColumn[]): string;
  /** Past values of one column, newest first, where the adapter keeps history ([TREE-09]). */
  columnHistory?(table: TableName, id: string, column: string): Promise<ColumnChange[]>;
}

/** Local-only UI state (expanded rows, pane width, last view, theme override). Never synced ([DATA-13]). */
export interface LocalState {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}
