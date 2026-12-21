// The physical schema shared by every adapter (docs/spec/data-model.md). Column names follow the
// spec, except the system columns, which use Evolu's names: createdAt, updatedAt, isDeleted.
// The schema is append-only ([DATA-23]): never rename or remove a table or column, never change a type.
import {
  ChangeTooBigError,
  isLocalMutation,
  UnknownColumnError,
  type LocalMutation,
  type LocalTableName,
  type MutationOp,
  type Row,
  type StorageColumns,
  type TableName,
} from './adapter';
import { changeOverLimit, MAX_CHANGE_BYTES, syncBytes } from './evolu/size';

export type ColumnType = 'text' | 'integer' | 'real' | 'json' | 'boolean';

/** What both adapters declare as their own columns (Evolu's names, which the stand-in copies; ADR 057). */
const STORAGE_COLUMNS: StorageColumns = {
  localOnly: ['ownerId'],
  managed: ['createdAt', 'updatedAt', 'ownerId'],
  created: 'createdAt',
  changed: 'updatedAt',
};

/** Whether a column holds JSON text, so a caller compares its values parsed, never as text (ADR 126). */
const isJsonColumn = (table: TableName, column: string): boolean =>
  (SCHEMA[table] as Record<string, ColumnType | undefined>)[column] === 'json';

/** The columns every synced row has beside its table's own: its id and its deletion, which a write may name. */
const SYNCED_SYSTEM = ['id', 'isDeleted'];

/**
 * [DATA-23] Whether a write may name a synced table's column: one this version's schema has, or its id or deletion. A
 * column a newer build added (stored on a database it opened, or arriving by sync) is not.
 */
const isKnownColumn = (table: TableName, column: string): boolean =>
  SYNCED_SYSTEM.includes(column) || column in SCHEMA[table];

/**
 * What both adapters tell core about their storage, from this schema: their own columns (ADR 057), the JSON ones
 * (ADR 126), and the ones this version knows ([DATA-23]).
 */
export const STORAGE_FACTS = { columns: STORAGE_COLUMNS, isJson: isJsonColumn, isKnown: isKnownColumn, syncBytes };

export const SCHEMA: Readonly<Record<TableName, Readonly<Record<string, ColumnType>>>> = {
  task: {
    parent_id: 'text',
    order_key: 'text',
    title: 'text',
    notes: 'text',
    status: 'text',
    completed_at: 'text',
    do_date: 'text',
    do_time: 'text',
    due_date: 'text',
    deadline: 'text',
    recurrence: 'json',
    created_by: 'text',
    updated_by: 'text',
    inbox: 'boolean', // [DATA-28] appended (ADR 019)
    someday: 'boolean', // [DATA-30] appended (ADR 020)
    created_at: 'text', // [DATA-35] appended (ADR 028): Evolu's createdAt can't be set, so imports couldn't restore it
    deleted_at: 'text', // [DATA-37] appended (ADR 033): when it went to the Trash
    purged_at: 'text', // [DATA-37] appended (ADR 033): when it was deleted forever
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
    // [DATA-45] appended (ADR 200 section E): a fixed time's `HH:MM`, its zone, and its instant in `toISOString()`'s form
    due_time: 'text',
    due_zone: 'text',
    due_at: 'text',
    deadline_time: 'text',
    deadline_zone: 'text',
    deadline_at: 'text',
    // [DATA-45] appended (ADR 200 section E): a series' count of occurrences done; a done copy's series, occurrence and subtask
    repeat_done: 'integer',
    repeat_of: 'text',
    repeat_date: 'text',
    copy_of: 'text',
    kind: 'text', // [DATA-69] appended (ADR 260): `reminder`, or none for a task (never written as `task`, decision 14)
  },
  task_prop: {
    task_id: 'text',
    property_id: 'text',
    value: 'json',
    orphaned: 'json',
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
  },
  task_tag: {
    task_id: 'text',
    tag: 'text',
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
  },
  // [DATA-40] appended (ADR 084 decision 6, ADR 087): one row per chosen option of a multi-select
  task_option: {
    task_id: 'text',
    property_id: 'text',
    option_id: 'text',
    creation_undone: 'boolean',
  },
  property_def: {
    key: 'text',
    name: 'text',
    type: 'text',
    options: 'json',
    default_value: 'json',
    show_as_chip: 'boolean',
    order_key: 'text',
    inherited: 'boolean', // [PROP-17] appended (ADR 020)
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
  },
  view: {
    name: 'text',
    icon: 'text',
    color: 'text',
    filter: 'json',
    layout: 'text',
    layout_opts: 'json',
    sort: 'json',
    group_by: 'json',
    hierarchy_mode: 'text',
    chip_props: 'json',
    drop_rules: 'json',
    pinned: 'boolean',
    sidebar_group_id: 'text',
    order_key: 'text',
    is_builtin: 'boolean',
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
    chips: 'text', // [PROP-14] appended (ADR 100): 'default' or 'chosen'
  },
  sidebar_group: {
    name: 'text',
    order_key: 'text',
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
  },
  setting: {
    key: 'text',
    value: 'json',
    creation_undone: 'boolean', // [EXP-05] appended (ADR 080 decision 7): a creation undone, which a merge import treats as missing
  },
};

const SQL_TYPE: Record<ColumnType, string> = {
  text: 'TEXT',
  integer: 'INTEGER',
  real: 'REAL',
  json: 'TEXT',
  boolean: 'INTEGER',
};

/**
 * [DATA-13] The tables on this device only, never synced (names starting with `_`); append-only like `SCHEMA`
 * ([DATA-23]). `_ui`: what the device keeps, JSON by key (`LocalState`). `_agent_step`: an agent's step, for its undo
 * list (ADR 250 decision 15): the token's id, when, its place among the token's steps (`seq`), and the step as core
 * writes it. `_agent_done`: what a committed step leaves that taking it back doesn't remove (decisions 8 and 10): the
 * tasks and the bytes it counted toward the token's ceiling and its answer by `request_id`. Every app carries them, empty where no
 * agent runs (one schema, ADR 153).
 */
export const LOCAL_SCHEMA: Readonly<Record<LocalTableName, Readonly<Record<string, ColumnType>>>> = {
  _ui: { value: 'json' },
  _agent_step: { token: 'text', at: 'text', body: 'json', seq: 'integer' },
  _agent_done: { token: 'text', at: 'text', tasks: 'integer', bytes: 'integer', request_id: 'text', answer: 'json' },
};

/** The columns `op` names that its table doesn't have, as `table.column`; a local op may not name `isDeleted` (it deletes by `type`). */
function unknownColumns(op: MutationOp | LocalMutation): string[] {
  if (op.type === 'delete') return [];
  const known = isLocalMutation(op)
    ? (c: string) => c === 'id' || c in LOCAL_SCHEMA[op.table]
    : (c: string) => isKnownColumn(op.table, c);
  return Object.keys(op.values)
    .filter((c) => !known(c))
    .map((c) => `${op.table}.${c}`);
}

/**
 * Checks a whole mutation before any of it is written, on every adapter (ADR 049, [SYNC-02]):
 * columns the schema doesn't have are refused with `UnknownColumnError` (the owner's choice,
 * 2026-10-02: Evolu would quarantine the value without a word), and so is a value storage can't hold
 * or a change too big to sync (Evolu would throw halfway through the batch).
 */
export function checkMutation(ops: readonly (MutationOp | LocalMutation)[]): void {
  // Unknown columns first: a file from a newer version should say so ([EXP-08]), whatever its values.
  const unknown = ops.flatMap(unknownColumns);
  if (unknown.length) throw new UnknownColumnError([...new Set(unknown)]);
  for (const op of ops) {
    if (op.type === 'delete') continue;
    for (const [c, v] of Object.entries(op.values)) {
      const storable = v === null || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v));
      if (!storable)
        throw new Error(`${op.table}.${c}: storage can’t store ${typeof v === 'number' ? String(v) : typeof v}`);
    }
  }
  for (const op of ops) {
    if (isLocalMutation(op)) continue; // [SYNC-02] a local table never syncs, so has no size limit
    const bytes = changeOverLimit(op.table, op.values);
    if (bytes !== null) throw new ChangeTooBigError(op.table, op.id, bytes, MAX_CHANGE_BYTES);
  }
}

/** CREATE TABLE statements for a plain SQLite database (the SQLite adapter). */
export function createTablesSql(): string {
  const tables = Object.entries({ ...SCHEMA, ...LOCAL_SCHEMA }).map(([table, columns]) => {
    const cols = [
      'id TEXT PRIMARY KEY',
      ...Object.entries(columns).map(([name, type]) => `${name} ${SQL_TYPE[type]}`),
      'createdAt TEXT', // the time of the row's first change, as in Evolu (ADR 049)
      'updatedAt TEXT', // null until its second change, as in Evolu
      'isDeleted INTEGER', // null unless written, as in Evolu: readers test `isDeleted IS NOT 1`
    ];
    return `CREATE TABLE IF NOT EXISTS ${table} (${cols.join(', ')});`;
  });
  return [
    ...tables,
    ...INDEXES.map((i) => `CREATE INDEX IF NOT EXISTS ${i.name} ON ${i.table} (${i.columns.join(', ')});`),
  ].join('\n');
}

/** An index both adapters declare. */
export interface IndexDef {
  name: string;
  table: TableName;
  columns: readonly string[];
}

/**
 * ADR 178 (B-48): the indexes of every adapter's database, made from this list alone. Evolu's primary key is
 * (`ownerId`, `id`), so without its own index a lookup by `id` scans the table (O(n²) in `tasks_v`); the stand-in's
 * key is `id`, where the index repeats it. Then the joins `tasks_v` makes by task.
 */
export const INDEXES: readonly IndexDef[] = [
  ...(Object.keys(SCHEMA) as TableName[]).map((table) => ({ name: `${table}_id`, table, columns: ['id'] })),
  { name: 'task_parent', table: 'task', columns: ['parent_id'] },
  { name: 'task_prop_task', table: 'task_prop', columns: ['task_id', 'property_id'] },
  { name: 'task_tag_task', table: 'task_tag', columns: ['task_id', 'tag'] },
  // arch-exception(task-option-table): the physical schema's own index on the table, no read or write of its rows
  { name: 'task_option_task', table: 'task_option', columns: ['task_id', 'property_id'] },
];

/** Evolu's code for a change set aside because the schema doesn't know its table or column (`QuarantineReason.Schema`). */
export const SCHEMA_QUARANTINE = 0;

/**
 * ADR 250 decision 11: what a database holds of synced data `SCHEMA` doesn't know, as `table.column`s, sorted. Read
 * through `query`, so both adapters answer the same: changes set aside as unknown (`evolu_message_quarantine`, its
 * schema reason only, never drift; a local table's row is no newer data), and the tables and columns a newer build
 * created in this database. A storage's own columns, and its own and local tables, aren't counted.
 */
export async function newerDataOf(query: (q: { sql: string; params: readonly unknown[] }) => Promise<Row[]>) {
  const known = (table: string) => (SCHEMA as Readonly<Record<string, Readonly<Record<string, ColumnType>>>>)[table];
  const own = new Set(['id', 'isDeleted', ...STORAGE_COLUMNS.managed]);
  const synced = (table: string) => !/^(_|evolu_|sqlite_)/.test(table);
  const quarantined = await query({
    sql: `SELECT DISTINCT "table" AS t, "column" AS c FROM evolu_message_quarantine WHERE "reason" = ${SCHEMA_QUARANTINE}`,
    params: [],
  });
  const tables = await query({ sql: "SELECT name AS t FROM sqlite_master WHERE type = 'table'", params: [] });
  const created = await Promise.all(
    tables
      .map((r) => String(r.t))
      .filter(synced)
      .map(async (t) =>
        (await query({ sql: 'SELECT name AS c FROM pragma_table_info(?)', params: [t] })).map((r) => ({ t, c: r.c })),
      ),
  );
  const newer = [...quarantined, ...created.flat()]
    .map((r) => ({ t: String(r.t), c: String(r.c) }))
    .filter(({ t, c }) => synced(t) && !own.has(c) && !(c in (known(t) ?? {})));
  return [...new Set(newer.map(({ t, c }) => `${t}.${c}`))].sort();
}
