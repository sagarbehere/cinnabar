// The StorageAdapter interface. `core` depends only on this file ([SYNC-01]).
// Implementations: the SQLite adapter (tests, benchmarks) and the Evolu adapter (apps).

export type SqlValue = string | number | null;
export type Row = Record<string, SqlValue>;

/** SQL with `?` placeholders and the values to bind, in order. */
export interface SqlQuery {
  sql: string;
  params: readonly unknown[];
}

export type TableName =
  'task' | 'task_prop' | 'task_tag' | 'task_option' | 'property_def' | 'view' | 'sidebar_group' | 'setting';

/** A write: two kinds, as Evolu has (R-150). Core makes every id, so neither generates one. */
export type MutationOp =
  /** Updates the given columns of an existing row. */
  | { type: 'update'; table: TableName; id: string; values: Row }
  /** Inserts the row if it doesn't exist, otherwise updates the given columns. */
  | { type: 'upsert'; table: TableName; id: string; values: Row };

/**
 * [DATA-13] A table on this device only (a name starting with `_`): never synced, exported or imported. `_ui` is
 * `LocalState`'s; the others are written by core's agent runner (ADR 250 decision 15).
 */
export type LocalTableName = '_ui' | '_agent_step' | '_agent_done';

/**
 * [SYNC-02] A write to a local table, in the same transaction as the synced ops beside it. `_ui` is left out: its one
 * writer is `LocalState`, which keeps its lock and its copy in memory. A delete removes the row, its space reused.
 */
export type LocalMutation =
  | { type: 'upsert'; table: Exclude<LocalTableName, '_ui'>; id: string; values: Row }
  | { type: 'delete'; table: Exclude<LocalTableName, '_ui'>; id: string };

/** Whether `op` writes a local table: the one test of the two kinds, which share `upsert`. */
export const isLocalMutation = (op: MutationOp | LocalMutation): op is LocalMutation => op.table.startsWith('_');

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
 * [SYNC-02] A change too big to sync, refused before anything of the mutation was written (B-17): the
 * table, the row and how big it is, so a caller can name it.
 */
export class ChangeTooBigError extends Error {
  constructor(
    readonly table: string,
    readonly id: string,
    readonly bytes: number,
    readonly limit: number,
  ) {
    super(`${table}: storage can’t store a change of ${bytes} bytes (at most ${limit}, so it can sync)`);
    this.name = 'ChangeTooBigError';
  }
}

/**
 * [UI-73] Storage reported that a write failed (ADR 052, Q72): it may or may not have been stored, so
 * the caller shows the storage banner, not a failure of its own. `cause` is the storage's own error.
 */
export class StorageWriteError extends Error {
  constructor(cause: unknown) {
    super('Storage reported that a write failed; it may or may not have been stored.', { cause });
    this.name = 'StorageWriteError';
  }
}

/**
 * [UI-73] A storage fault, classified by the adapter so the app never reads the database's own error
 * types (ADR 052): no database to use (`needs-newer-version`, `other-version-open`, `held-elsewhere`),
 * or an error while running (`runtime`). Sync problems aren't faults: the sync status shows them.
 */
export interface StorageFault {
  kind: 'needs-newer-version' | 'other-version-open' | 'held-elsewhere' | 'runtime';
  /** The raw error, for the console only. */
  detail: unknown;
}

declare const FAILURE_KIND: unique symbol;

/**
 * [UI-113] ADR 232 decision 7: a failure as the diagnostic log may name it: each link's type and code, never its
 * message, which may quote what failed on ("SqliteWasmCompileError ← RangeError"). Made only by `failureKind`
 * (`failure-words.ts`); core's line-maker takes nothing else. Declared here, the one storage module core may import.
 */
export type FailureKind = string & { readonly [FAILURE_KIND]: true };

/**
 * [UI-76] This account's sync, as storage reads it from the sync engine (ADR 143), so the app never reads Evolu's
 * own types: nothing syncs it (`none`), `syncing`, `synced`, every connection `lost` (since `since`, ms), `failed`
 * with its cause, or one change `skipped` (it couldn't be read or sent; everything else syncs; `detail` its type). Only
 * `synced` has a time of its own, `upToDateSince` (ms): when it last became up to date with a relay (ADR 194).
 */
export type SyncStatus =
  | { state: 'none' | 'syncing' }
  | { state: 'synced'; upToDateSince: number }
  | { state: 'lost'; since: number }
  | { state: 'failed'; problem: SyncProblem; detail: string }
  | { state: 'skipped'; detail: string };

/**
 * [UI-76] What stopped syncing: the relay holds all it allows (`quota`), the two sides speak different versions,
 * the relay holds another write key, this device couldn't store what came (`device-storage`), or anything else,
 * whose type is the status's `detail`.
 */
export type SyncProblem = 'quota' | 'version' | 'write-key' | 'device-storage' | 'other';

/** Columns the storage keeps for itself (ADR 057). */
export interface StorageColumns {
  /** Columns only this device has: never exported. */
  readonly localOnly: readonly string[];
  /** Columns the storage writes itself: an import never sets them. */
  readonly managed: readonly string[];
  /** The columns saying when a row was first written, and when it last changed. */
  readonly created: string;
  readonly changed: string;
}

export interface StorageAdapter {
  /** A random id in the storage layer's format. */
  createId: () => string;
  /** A deterministic id derived from a string ([DATA-21], [DATA-25]). */
  idFromString: (key: string) => string;
  /** Runs a read-only query. */
  query: <R extends Row = Row>(q: SqlQuery) => Promise<R[]>;
  /**
   * [SYNC-03] Calls `listener` whenever data changes, locally or by sync, whatever time the change
   * was made (ADR 057): driven by a counter of applied changes, never by compared values. For this
   * device's own writes it fires before `mutate` resolves. A write to local tables alone is no data change: it calls
   * no listener. Returns an unsubscribe function.
   */
  onChange: (listener: () => void) => () => void;
  /** The storage's own columns, so core never names them (ADR 057). */
  readonly columns: StorageColumns;
  /** Whether a column holds JSON text: two values of it are the same when they parse the same (ADR 126). */
  isJson: (table: TableName, column: string) => boolean;
  /**
   * [DATA-23] Whether a write may name the column: this version's schema has it (or it is the row's id or deletion). A
   * stored row may hold others, a newer build's, which `mutate` refuses.
   */
  isKnown: (table: TableName, column: string) => boolean;
  /** [AGENT-45] The bytes synced ops take as sync encodes them, as `mutate`'s size check measures a change ([SYNC-02]). */
  syncBytes: (ops: readonly MutationOp[]) => number;
  /**
   * Applies all ops, synced and local, in one transaction: all persist or none do ([SYNC-02]). Rejects with
   * `UnknownColumnError` or `ChangeTooBigError` before anything is written, or with `StorageWriteError` when storage
   * reports the write failed.
   */
  mutate: (ops: readonly (MutationOp | LocalMutation)[]) => Promise<void>;
  /**
   * ADR 250 decision 11: the `table.column`s of synced data this version's schema doesn't know, sorted: changes storage
   * set aside as unknown (a newer version's columns or tables, received by sync), and columns or tables a newer build
   * added to this database when it opened it. Empty when the account holds nothing newer.
   */
  newerData: () => Promise<readonly string[]>;
}

/**
 * State kept on this device only, never synced ([DATA-13]). What is stored is read only through core's readers
 * (`readLocal`, ADR 160), so `get` returns it unread. ADR 230: on Evolu, `get` answers from a copy in memory, so a read
 * nothing prompted may see another window's write a moment late, until it is heard; a read a change prompts (`onChange`)
 * sees it, and a read inside `oneAtATime` where the app may have several windows reads the database. A value whose
 * stored form doesn't read (not JSON) reads as undefined, never a rejection.
 */
export interface LocalState {
  get: (key: string) => Promise<unknown>;
  /** Rejects with `StorageWriteError` when storage reports the write failed. */
  set: (key: string, value: unknown) => Promise<void>;
  /** ADR 167: calls `listener` after a kept value changes, set by this window or another on the device. Returns how to stop. */
  onChange: (listener: () => void) => () => void;
  /**
   * ADR 167, R-304: runs `job` while no other window on the device runs one on this state (a Web Lock in a browser):
   * a read, change and write of a kept value, so two windows' changes never overwrite each other (core's `updateLocal`).
   * It can't be entered twice: a job that asks for it again (a `writeLocal` inside it) waits for itself, and every
   * window's kept writes with it, until the page goes.
   */
  oneAtATime: <T>(job: () => Promise<T>) => Promise<T>;
}

// [UI-113] ADR 224's amendment: what the iOS build's measure collects (`request-trace.ts`, `web.ts`), declared here so
// core, which words it (`trace-lines.ts`), reads storage's own shapes.

/** A file operation of the database worker's, by name, and how long it took. */
export interface FileOp {
  op: string;
  ms: number;
}

/** One request through Evolu's database queue, as far as it got: times are the workers' wall clock, in milliseconds. */
export interface DatabaseRequest {
  /** Evolu's words for it: "Read/Query", "Write/Mutate", "CreateSyncMessages", "ApplySyncMessage". */
  kind: string;
  queuedAt: number;
  sentAt: number;
  /** When the coordinator received the answer; null until it did. */
  answeredAt: number | null;
  /** The database worker's own times (`startedAt`: as it received the request) and file operations; null until it ended it. */
  ran: {
    startedAt: number;
    endedAt: number;
    fileOps: number;
    fileMs: number;
    slowest: FileOp | null;
    /** The file pool's retries of its opening since the last request ended, each with its delay. */
    retries: readonly number[];
  } | null;
}

/** One of Evolu's messages delivered late: its type (`message`), the context it reached, when posted and when handled. */
export interface Delivery {
  message: string;
  to: string;
  postedAt: number;
  receivedAt: number;
}

/** A gap in a context's event loop: its thread frozen or busy for `ms`, ending `at`. */
export interface ThreadGap {
  in: string;
  at: number;
  ms: number;
}

/** A lock granted late: its name, the context that asked, when asked and when granted. */
export interface LockWait {
  name: string;
  in: string;
  requestedAt: number;
  grantedAt: number;
}

/** What the trace read between two instants. */
export interface Stages {
  requests: DatabaseRequest[];
  deliveries: Delivery[];
  gaps: ThreadGap[];
  locks: LockWait[];
}

/** [UI-113] ADR 224's amendment: what the iOS build's measure collected, and which workers didn't answer in time. */
export interface CollectedTrace {
  /** Its entries between two instants; empty in a build without the measure. */
  between: (from: number, to: number) => Stages;
  /** The contexts whose entries are missing: "page" in a build without the measure, a worker that didn't answer in time. */
  missing: readonly TraceContext[];
}

/** [UI-113] ADR 224's amendment: the contexts the measure records in, by the name each writes on its entries. */
export type TraceContext = 'page' | 'coordinator' | 'database' | 'worker';
