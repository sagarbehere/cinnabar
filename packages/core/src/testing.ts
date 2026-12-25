// Test support for core (not exported from index.ts): an in-memory SQLite adapter with a fixed clock.
import { copiedValues, isSigned, OTHER_DEVICE } from './tables';
import { asPropId, asPropKey, type Change, type PropId, type PropertyType } from '@cinnabar/filter';
import { FIXTURE_PROPERTIES, FIXTURE_TODAY, fixtureOptionId } from '@cinnabar/filter/testing';
import {
  isLocalMutation,
  type LocalMutation,
  type LocalState,
  type LocalTableName,
  type Row,
  type SqlValue,
  type StorageAdapter,
  type TableName,
  type MutationOp,
} from '@cinnabar/storage/adapter';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { openTestEvolu } from '@cinnabar/storage/testing';
import { scaledTimeout } from '../../../scripts/lib/load-limits';
import { createSqliteAdapter, type SqliteAdapter } from '@cinnabar/storage/sqlite';
import { dayStartIn, zonedInstant, type Clock } from './clock';
import type { CoreContext } from './context';
import { logDetail, logLine, type LogLine } from './log-detail';
import type { WakeStep } from './wake-log';
import { createContext } from './wiring';
import {
  findPropertyByKey,
  getTask,
  loadSchema,
  propertyByKey,
  queryTasks,
  type DecodedTask,
  type PropertyDef,
  type Schema,
} from './query';
import { repeatSubjectsOf, type RepeatSubject } from './series-state';
import type { PlanContext } from './repeat-plan';
import { appendKey, compareOrder, seedKeys } from './ordering';
import { doneCopyId } from './ids';
import { createFixtureProperties, FIXTURE_DEVICE } from './seed/build';
import { createTaskTx, updateTasksTx, type NewTask, type TaskPatch } from './tasks';
import { createTask, deleteTasks, updateTasks } from './operations/tasks';
import { HOME_TIME_ZONE_SETTING, setSettingTx } from './settings';
import { BOOKKEEPING, type Tx, inTx } from './tx';
import type { AgentStep } from './commands/describe-step';
import type { StepRefusal } from './agent/checks';
import { AGENT_TOOLS } from './agent/presets';
import type { AGENT_STEPS, AgentStepOf, StepTable } from './agent/steps';
import { createAgentRunner, type AgentRunner, type RunnerReport } from './agent/runner';
import type { CommandContext, DeviceActions, UiActions } from './commands/registry';
import { TEXT_SIZES } from './commands/text-size';
import { UndoStack } from './commands/undo';
import { NOTHING_LOADED } from './property-for-p';
import { maintenance, type MaintenanceReport } from './maintenance';
import { getView, seedNewAccount, type View } from './views';
import { createSidebarGroup, createView } from './operations/views';
import { createProperty, renamePropertyKey, updateProperty } from './operations/properties';
import { makeNewTaskTx, newTaskChanges } from './new-task-in-view';
import type { NewTaskInput } from './typed-repeat';
import { readRecurrence, recurrenceText } from './recurrence';
import { DEFAULT_WORKDAYS, writeRule } from './repeat-rule';

/**
 * A clock frozen at 9:00 on `today` in `timeZone` (UTC unless given), so its now is on its today there (R-472): the one frozen
 * clock for tests (R-39, R-04). A clock whose now moves is `zonedClock(zone, () => now)`, its today following its now.
 */
export const fixedClock = (today: string = FIXTURE_TODAY, timeZone = 'UTC'): Clock => ({
  now: () => zonedInstant(today, '09:00', timeZone),
  today: () => today,
  timeZone,
  dayStart: (d) => dayStartIn(d, timeZone),
});

/** A clock on `FIXTURE_TODAY` whose instant stays at `at` until `set` moves it: ages of stored rows, by the clock. */
export function movableClock(at: string): Clock & { set: (iso: string) => void } {
  let now = at;
  return { ...fixedClock(), now: () => now, set: (iso) => void (now = iso) };
}

/** `fixedClock()`'s day and instant (`FIXTURE_TODAY`, 9:00 UTC) to start with; each `now()` call advances one second. */
export function testClock(start = Date.parse(fixedClock().now())): Clock {
  let t = start;
  return { ...fixedClock(FIXTURE_TODAY), now: () => new Date((t += 1000)).toISOString() };
}

export interface TestCore<S extends StorageAdapter = StorageAdapter> {
  ctx: CoreContext;
  storage: S;
  warnings: string[];
  schema: () => Promise<Schema>;
  /**
   * Creates a task as every write path does (`createTask`: a top-level one in the Inbox, typed options added to what it
   * inherits) and returns its id. `asLeft`: the row as an older version or another path left it, written as given (R-200).
   */
  task: (input: NewTask, o?: { asLeft?: boolean }) => Promise<string>;
}

interface CoreOptions {
  device?: string;
  clock?: Clock;
}

/** A test core on a storage the caller opened (the sync harness's replicas, tests/sync). */
export function coreOn<S extends StorageAdapter>(storage: S, o: CoreOptions, clock: Clock = testClock()): TestCore<S> {
  const warnings: string[] = [];
  const ctx = createContext({
    storage,
    device: o.device ?? FIXTURE_DEVICE,
    clock,
    logger: { warn: (m) => warnings.push(m) },
  });
  const schema = () => loadSchema(ctx);
  return {
    ctx,
    storage,
    warnings,
    schema,
    task: async (input, o = {}) => {
      const s = await schema();
      let id = '';
      await inTx(ctx, async (tx) => {
        id = o.asLeft ? await createTaskTx(tx, ctx, s, input) : (await createTask(tx, ctx, s, input)).id;
      });
      return id;
    },
  };
}

/** A core on the SQLite stand-in, synchronously: the default for unit tests. */
export function createTestCore(o: CoreOptions = {}): TestCore<SqliteAdapter> {
  const clock = o.clock ?? testClock();
  return coreOn(createSqliteAdapter({ now: clock.now }), o, clock);
}

/** The adapters a test can run on (ADR 049, decision 3). */
export type TestAdapter = 'sqlite' | 'evolu';

/** A core on the given adapter; Evolu runs in Node, in memory, with no relay. */
export async function openTestCore(o: CoreOptions & { adapter?: TestAdapter } = {}): Promise<TestCore> {
  const clock = o.clock ?? testClock();
  if (o.adapter !== 'evolu') return createTestCore(o);
  const { adapter } = await openTestEvolu('core-test'); // closed when the file ends
  return coreOn(adapter, o, clock);
}

/**
 * [ADR 049] The core for tests that run on both adapters: the Vitest project `evolu` sets
 * TEST_ADAPTER=evolu and runs them again on Evolu (vitest.config.ts).
 */
export const testCore = (o: CoreOptions = {}): Promise<TestCore> =>
  openTestCore({ ...o, adapter: process.env.TEST_ADAPTER === 'evolu' ? 'evolu' : 'sqlite' });

/** ADR 186, B-86: how many queries `run` makes on `t`'s storage, for a test that a job's reads don't grow with the data. */
export async function countQueries(t: TestCore, run: () => Promise<unknown>): Promise<number> {
  const storage = t.ctx.storage;
  const query = storage.query.bind(storage);
  let count = 0;
  storage.query = ((q) => (count++, query(q))) as typeof storage.query;
  try {
    await run();
  } finally {
    storage.query = query;
  }
  return count;
}

/** Runs a core operation (`op(tx, ctx, schema, input)`, ADR 077) on a test core in one transaction, as a command does; returns its result. */
export async function runOp<I, R>(
  t: TestCore,
  op: (tx: Tx, ctx: CoreContext, schema: Schema, input: I) => Promise<R>,
  input: I,
): Promise<R> {
  const schema = await t.schema();
  let result: R | undefined;
  await inTx(t.ctx, async (tx) => void (result = await op(tx, t.ctx, schema, input)));
  return result as R;
}

/** A property's id by its key, for a test that names it by key where a command takes its id (ADR 125). */
export const propertyIdOf = async (t: Pick<TestCore, 'schema'>, key: string): Promise<PropId> =>
  propertyByKey(await t.schema(), key, { flagged: true }).id;

/** Adds the fixture's properties (the Paper mocks: Priority, Energy, Estimate, Context, Waiting on), as the seed does. */
export const addMockProperties = (t: TestCore): Promise<void> => createFixtureProperties(t.ctx);

/**
 * [AGENT-10] [PROP-20] [CMD-21] A phrase each property type's editor in the app takes, by type (a select's options P1 and P2,
 * a multi-select's Laptop and Phone): the agent's `props` are read by the same readers, so its test and the date picker's
 * read this one table, and a type added fails to compile here.
 */
export const EDITOR_PHRASES = {
  text: 'Ask Sam',
  long_text: 'Bring the plans',
  url: 'https://example.org/plans',
  number: '42',
  duration: '1h 30m',
  date: 'fri 5pm',
  boolean: 'yes',
  select: 'P2',
  multi_select: 'Laptop, Phone',
} as const satisfies Record<PropertyType, string>;

/** [DATA-31] A test core with the fixture's properties and a yes/no Blocked, Blocked and Context both passed down to children. */
export async function inheritingCore(): Promise<TestCore<SqliteAdapter>> {
  const t = createTestCore();
  await addMockProperties(t);
  const blocked = await runOp(t, createProperty, { key: 'blocked', name: 'Blocked', type: 'boolean' });
  await runOp(t, updateProperty, { id: blocked, edit: { inherited: true } });
  await runOp(t, updateProperty, {
    id: propertyByKey(await t.schema(), 'context', { flagged: false }).id,
    edit: { inherited: true },
  });
  return t;
}

/** Renames a property's key as Settings does once the person has confirmed it, in one transaction over `schema`; returns its change set. */
export const renamedKey = (t: TestCore, schema: Schema, from: string, to: string) =>
  inTx(
    t.ctx,
    async (tx) =>
      void (await renamePropertyKey(tx, t.ctx, schema, {
        id: propertyByKey(schema, from, { flagged: true }).id,
        key: to,
        confirmed: true,
      })),
  );

/** A property definition with readable ids (`p-<key>`, and filter's `fixtureOptionId` for options), for tests that need no storage. */
export const propertyDef = (
  key: string,
  name: string,
  type: PropertyDef['type'],
  options: readonly string[] = [],
  order = key,
): PropertyDef => ({
  id: asPropId(`p-${key}`),
  key: asPropKey(key),
  name,
  type,
  options: options.map((label) => ({ id: fixtureOptionId(label), label })),
  default_value: null,
  show_as_chip: false,
  inherited: false,
  order_key: order,
});

/** The fixture's properties as definitions (ADR 050), then `extras`: one with a fixture key replaces it. */
export function fixtureDefs(...extras: PropertyDef[]): PropertyDef[] {
  const keys = seedKeys(FIXTURE_PROPERTIES.length);
  const base = FIXTURE_PROPERTIES.map((p, i) => ({
    ...propertyDef(p.key, p.name, p.type, p.options, keys[i]),
    show_as_chip: !!p.showAsChip,
  }));
  return [...base.filter((p) => !extras.some((e) => e.key === p.key)), ...extras].sort(compareOrder);
}

export const optionId = (schema: Schema, key: string, label: string): string => {
  const o = findPropertyByKey(schema, key, { flagged: false })?.options.find((x) => x.label === label);
  if (!o) throw new Error(`no option ${key}=${label}`);
  return o.id;
};

// Reading back what a test did (docs/architecture.md §2, ADR 049): through core's reads, as the app
// reads. `storedRows` is the one exception, for the rules that are about rows themselves.

/** Every live task, decoded as the app reads it, in stored order ((order_key, id)). */
export async function liveTasks(t: TestCore): Promise<DecodedTask[]> {
  return queryTasks(t.ctx, await t.schema());
}

/** A live task by id, as the app reads it. */
export async function readTask(t: TestCore, id: string): Promise<DecodedTask> {
  const row = await getTask(t.ctx, await t.schema(), id);
  if (!row) throw new Error(`no live task ${id}`);
  return row;
}

/** The titles of a task's live subtasks (or the top-level tasks), in stored order. */
export async function childTitles(t: TestCore, parentId: string | null): Promise<string[]> {
  return (await liveTasks(t)).filter((r) => r.parent_id === parentId).map((r) => r.title);
}

/** The one live task with this title. */
export async function taskByTitle(t: TestCore, title: string): Promise<DecodedTask> {
  const found = (await liveTasks(t)).filter((r) => r.title === title);
  // arch-exception(hand-quoted-title): a developer's error names the test's task in full, to find it
  if (found.length !== 1) throw new Error(`${found.length} live tasks titled “${title}”`);
  return found[0]!;
}

/**
 * ADR 167, R-304: what two windows of a device share, where a read lets the other window run before the reader writes,
 * as a store across windows does; `unlocked`, its `oneAtATime` doesn't wait, as before the lock.
 */
export function windowsLocalState(initial: Record<string, unknown> = {}, o: { unlocked?: boolean } = {}): LocalState {
  const local = createMemoryLocalState(initial);
  const yielding = async (key: string) => {
    const read = await local.get(key);
    await new Promise((resolve) => setTimeout(resolve, 1)); // the other window runs
    return read;
  };
  return { ...local, get: yielding, ...(o.unlocked ? { oneAtATime: (job) => job() } : {}) };
}

/**
 * A property test's timeout when each case writes and reads through the storage ([CMD-44]'s 100 edits, [DATA-43]'s 300
 * reads): on Evolu about 300 ms a case, 30 s alone (2026-12-25), twice that beside the full run's other steps, which
 * stretches it as every wait (ADR 217's amendment). Each such test passes it, rather than the project's timeout raised for all.
 */
export const PROPERTY_ON_STORAGE_MS = scaledTimeout(90_000);

/**
 * A test that writes many rows one at a time through the storage before it reads (a chain past `MAX_DEPTH`): about
 * 0.5 s alone, past the project's 5 s beside the full run's other steps on a loaded Mac; stretched there too.
 */
export const MANY_WRITES_MS = scaledTimeout(30_000);

// Writing rows as they arrive from elsewhere (ADR 120): the one way tests write rows; `storedRows` reads them.

/** The device a row from elsewhere is signed with, unless a test names another (ADR 120). */
export { OTHER_DEVICE };

/** One row written from elsewhere; with no `id`, a new row. */
export interface ElsewhereWrite {
  table: TableName;
  id?: string;
  values: Row;
}

interface ElsewhereOptions {
  device?: string;
}

/**
 * [ADR 120] Rows as another device, an older version or a newer one left them, arriving by sync: one
 * mutation straight to storage, outside any command and any check. A row of a table with a signer
 * (`updated_by`, only `task` today) is signed by `device` (`OTHER_DEVICE` unless given; `values` may set
 * `updated_by` itself). A write to a row that isn't there makes it, on both adapters (ADR 049 decision 2).
 */
export function writtenElsewhere(
  t: Pick<TestCore, 'storage'>,
  table: TableName,
  id: string,
  values: Row,
  o?: ElsewhereOptions,
): Promise<void>;
export function writtenElsewhere(
  t: Pick<TestCore, 'storage'>,
  writes: readonly ElsewhereWrite[],
  o?: ElsewhereOptions,
): Promise<void>;
export async function writtenElsewhere(
  t: Pick<TestCore, 'storage'>,
  rows: TableName | readonly ElsewhereWrite[],
  ...rest: unknown[]
): Promise<void> {
  const [writes, o] =
    typeof rows === 'string'
      ? [[{ table: rows, id: rest[0] as string, values: rest[1] as Row }], rest[2] as ElsewhereOptions | undefined]
      : [rows, rest[0] as ElsewhereOptions | undefined];
  const device = o?.device ?? OTHER_DEVICE;
  const signed = (table: TableName): Row => (isSigned(table) ? { [BOOKKEEPING]: device } : {}); // the catalogue's fact (R-58 review F1)
  await t.storage.mutate(
    writes.map((w) => ({
      type: 'upsert',
      table: w.table,
      id: w.id ?? t.storage.createId(),
      values: { ...signed(w.table), ...w.values },
    })),
  );
}

/**
 * [UI-102] The repeat picker's and builder's tests: a core whose today is FIXTURE_TODAY (Sun 27 Sep 2026), the plan's
 * context (the week from Monday), and tasks read as a repeat's subjects, as `tasks_v` reads them.
 */
export async function repeatTestCore(): Promise<{
  t: TestCore;
  plan: PlanContext;
  subjects: (...ids: string[]) => Promise<RepeatSubject[]>;
}> {
  const t = await testCore();
  return {
    t,
    plan: { clock: t.ctx.clock, weekStart: 1, workdays: DEFAULT_WORKDAYS },
    subjects: async (...ids) => repeatSubjectsOf(t.ctx, await t.schema(), ids),
  };
}

/** [DATA-51] Gives task `id` a repeat as another device stored it: its rule's text, read or not (setting one: `setRepeat`). */
export async function repeatStored(
  t: Pick<TestCore, 'storage'>,
  id: string,
  rule: string,
  o: { from?: string; anchor?: string; done?: number } = {},
): Promise<void> {
  const recurrence = recurrenceText(rule, o.from ?? 'schedule', o.anchor ?? 'do');
  await writtenElsewhere(t, 'task', id, { recurrence, repeat_done: o.done ?? 0 });
}

/**
 * [DATA-57] [DATA-56] A done copy of `series`'s occurrence on `date` (a subtask's, with `sub`: its `copy_of`), as another
 * device's step stored it: `copyRow`'s row (`done-copy.ts`): every writable column of the series' (or the subtask's) stored
 * row as it is now (by [DATA-23]'s rule for a column this version doesn't know), then done, completed and created now,
 * without a repeat, its id made from its columns, under the series' own parent or `parent`; `values` over it. Its tags
 * and values aren't copied. A copy built another way is a malformed one on purpose, and says so.
 */
export async function doneCopyStored(
  t: TestCore,
  series: string,
  date: string,
  o: { sub?: string; parent?: string | null; values?: Row } = {},
): Promise<string> {
  const id = doneCopyId(t.ctx, series, date, o.sub);
  const [source] = await storedRows(t, 'task', { id: o.sub ?? series });
  if (!source) throw new Error(`doneCopyStored: no task ${o.sub ?? series}`);
  const [seriesRow] = o.sub ? await storedRows(t, 'task', { id: series }) : [source];
  const at = t.ctx.clock.now();
  const { [BOOKKEEPING]: _signer, ...columns } = copiedValues(t.storage, 'task', source);
  await writtenElsewhere(t, 'task', id, {
    ...columns,
    parent_id: o.parent !== undefined ? o.parent : (seriesRow?.parent_id ?? null),
    order_key: appendKey(null, id),
    created_at: at,
    created_by: OTHER_DEVICE,
    status: 'done',
    completed_at: at,
    recurrence: null,
    repeat_done: null,
    repeat_of: series,
    repeat_date: date,
    copy_of: o.sub ?? null,
    ...o.values,
  });
  return id;
}

/** [CMD-10] [DROP-01] A task created in `view` (one not stored too), as `createTask` makes one in a view: the view's changes, then the task. */
export async function createdInView(
  t: TestCore,
  view: View,
  task: NewTaskInput,
): Promise<{ id: string; changes: Change[] }> {
  const s = await t.schema();
  let made = { id: '', changes: [] as Change[] };
  await inTx(t.ctx, async (tx) => {
    const changes = await newTaskChanges(t.ctx, s, { view, task });
    made = { id: (await makeNewTaskTx(tx, t.ctx, s, { input: task, changes })).id, changes };
  });
  return made;
}

/** [VIEW-18] A pinned view "By priority" over every task, grouped by the fixture's Priority, made with `schema`; returns it as stored. */
export async function byPriorityView(t: TestCore, schema: Schema): Promise<View> {
  let id = '';
  await inTx(
    t.ctx,
    async (tx) =>
      void (id = await createView(tx, t.ctx, schema, {
        pinned: true,
        name: 'By priority',
        filter: { all: [] },
        group_by: { by: 'field', field: propertyByKey(schema, 'priority', { flagged: true }).key },
      })),
  );
  return getView(t.ctx, id);
}

/** [DATA-51] A task's stored repeat as its RRULE text, what it counts from and its anchor; undefined with none, or one that can't be read. */
export async function storedRepeat(
  t: Pick<TestCore, 'storage'>,
  id: string,
): Promise<{ rule: string; from: string; anchor: string } | undefined> {
  const [row] = await storedRows(t, 'task', { id });
  const r = readRecurrence(row?.recurrence);
  return r === null || r === 'unreadable' ? undefined : { rule: writeRule(r.rule), from: r.from, anchor: r.anchor };
}

/** [ADR 120] A live task made through core, then left with `values` by another device or an older version. */
export async function storedAs(
  t: TestCore,
  values: Row,
  o: ElsewhereOptions & { title?: string } = {},
): Promise<string> {
  const id = await t.task({ title: o.title ?? 'Plan trip' });
  await writtenElsewhere(t, 'task', id, values, o);
  return id;
}

/**
 * Stored rows, deleted ones included, ordered by id: only for the rules that are about rows
 * themselves ([DATA-20]–[DATA-25]: one row per value or tag, derived row ids, reuse; the write rules
 * of docs/architecture.md §4: row identity, lifecycle columns, convergence; and stored columns no read
 * exposes, such as [PROP-10]'s `orphaned`; a local table's rows, [DATA-13]), which no read can show. The
 * owner's choice, 2026-10-02 (ADR 049). Every other check reads through core.
 */
export async function storedRows(
  t: Pick<TestCore, 'storage'>,
  table: TableName | LocalTableName,
  where: Partial<Record<'id' | 'task_id' | 'property_id', string>> = {},
): Promise<Row[]> {
  const keys = Object.keys(where) as (keyof typeof where)[];
  const clause = keys.length ? ` WHERE ${keys.map((k) => `${k} = ?`).join(' AND ')}` : '';
  return t.storage.query({
    sql: `SELECT * FROM ${table}${clause} ORDER BY id`,
    params: keys.map((k) => where[k] as string),
  });
}

/**
 * [DATA-13] A row of a local table, as core's agent runner writes one (ADR 250 decision 15): for the rules about local
 * tables themselves, that they stay on the device and out of an export.
 */
export async function storedLocally(
  t: Pick<TestCore, 'storage'>,
  table: Exclude<LocalTableName, '_ui'>,
  id: string,
  values: Row,
): Promise<void> {
  await t.storage.mutate([{ type: 'upsert', table, id, values }]);
}

/**
 * [AGENT-45] The synced writes storage is given while `run` runs (local tables' left out), and their bytes as sync
 * encodes them: what a step or an undo really sent.
 */
export async function syncedWritesDuring(
  t: Pick<TestCore, 'storage'>,
  run: () => Promise<unknown>,
): Promise<{ ops: MutationOp[]; bytes: number }> {
  const ops: MutationOp[] = [];
  const mutate = t.storage.mutate;
  t.storage.mutate = (all) => {
    ops.push(...all.filter((op): op is MutationOp => !isLocalMutation(op)));
    return mutate(all);
  };
  try {
    await run();
  } finally {
    t.storage.mutate = mutate;
  }
  return { ops, bytes: t.storage.syncBytes(ops) };
}

/** The agent's local rows committed as its runner commits them (an upsert or a delete), in one commit. */
export async function committedLocally(t: Pick<TestCore, 'storage'>, ...ops: LocalMutation[]): Promise<void> {
  await t.storage.mutate(ops);
}

/**
 * ADR 250 decision 11: a change a newer version's device sent, of a table or column this schema doesn't know, as the
 * storage sets it aside on arrival (the stand-in's quarantine): for the agent's version gate.
 */
export function receivedFromNewer(
  t: Pick<TestCore<SqliteAdapter>, 'storage'>,
  change: { table: string; id: string; column: string; value: SqlValue },
): void {
  t.storage.receivedFromNewer(change);
}

/** [R-197] A stand-in for the UI's and the device's actions that records each call as a line in `calls`; typed, so a new action must be added here. */
function recordingUi(): { ui: UiActions; device: DeviceActions; calls: string[] } {
  const calls: string[] = [];
  let textSize: number = TEXT_SIZES.default; // [UI-94] as a device keeps it: what it sets, it shows
  const ui: UiActions = {
    openPalette: () => void calls.push('palette'),
    moveSelection: (d, e) => void calls.push(`select ${d} ${e}`),
    openDetail: () => void calls.push('detail'),
    closeDetail: () => void calls.push('close'),
    closePane: () => void calls.push('pane'),
    setExpanded: (x) => void calls.push(`expand ${x}`),
    foldAll: (mode) => void calls.push(`fold all ${mode}`),
    foldGroup: (folded, group) => void calls.push(`${folded ? 'fold' : 'unfold'} group ${group ?? 'selected'}`),
    toGroup: (direction) => void calls.push(`to group ${direction}`),
    startRename: () => void calls.push('rename'),
    openPicker: (k, key) => void calls.push(key ? `picker ${k} ${key}` : `picker ${k}`),
    jumpToPinnedView: (n) => void calls.push(`jump ${n}`),
    showShortcuts: () => void calls.push('shortcuts'),
    showFilterSyntax: () => void calls.push('filter syntax'),
    promptNewTask: (k) => void calls.push(`new ${k}`),
    openViewEditor: (id, tab) => void calls.push(`editor ${id} ${tab ?? ''}`),
    openNewView: (start) =>
      void calls.push(`new view ${start.name} ${JSON.stringify(start.filter)} from ${start.from.id}`),
    openSettings: (s, focus) => void calls.push(`settings ${s ?? ''}${focus ? ` ${focus}` : ''}`),
    pickSidebarGroup: (purpose) => void calls.push(`group:${purpose}`),
    editSidebarGroup: (id) => void calls.push(`edit-group:${id ?? 'new'}`),
    selectAll: () => void calls.push('select all'),
    startSelecting: () => void calls.push('start selecting'),
    stopSelecting: () => void calls.push('stop selecting'),
    openQuickFilter: () => void calls.push('quick filter'),
    openTrash: () => void calls.push('trash'),
    openHelp: () => void calls.push('help'),
    openLicence: () => void calls.push('licence'),
    openOpenSource: () => void calls.push('open source'),
    openProjectLink: (link) => void calls.push(`link ${link}`),
    showTag: (tag) => void calls.push(`tag ${tag}`),
    openTask: (id) => void calls.push(`open ${id}`),
    askCompleteSubtasks: (q) =>
      void calls.push(
        `ask ${q.message} / ${q.only}${q.again ? ` / again ${q.again.command} ${JSON.stringify(q.again.args)}` : ''}`,
      ),
    confirmKeyTakeover: (q) =>
      void calls.push(`takeover ${q.newKey}: ${q.text.before}\`${q.text.code}\`${q.text.after}`),
    openSyncSetup: () => void calls.push('sync setup'),
    openAddDevice: () => void calls.push('add device'),
    askRemoveSync: () => void calls.push('ask remove'),
    askErase: () => void calls.push('ask erase'),
    openTextSize: () => void calls.push('text size panel'),
    showViews: () => void calls.push('views'),
    back: () => void calls.push('back'),
  };
  const device: DeviceActions = {
    renameDevice: (label) => void calls.push(`device ${label}`),
    setNotify: (on) => void calls.push(`notify ${on}`),
    setMorningSummary: (on) => void calls.push(`morning summary ${on}`),
    setMacUpdates: (on) => void calls.push(`mac updates ${on}`),
    setDetailedTiming: (on) => void calls.push(`detailed timing ${on}`),
    clearDiagnostics: () => void calls.push('clear diagnostics'),
    openNotifySettings: () => void calls.push('notify settings'),
    setTheme: (theme) => void calls.push(`theme ${theme}`),
    textSize: () => textSize,
    setTextSize: (size) => void (calls.push(`text size ${size}`), (textSize = size ?? TEXT_SIZES.default)),
    startSync: (relay) => void calls.push(`sync ${relay}`),
    joinAccount: (phrase, relay) => void calls.push(`join ${phrase} ${relay}`),
    pauseSync: (paused) => void calls.push(`pause ${paused}`),
    removeSync: () => void calls.push('remove'),
    eraseData: () => void calls.push('erase'),
    protectData: () => void calls.push('protect'),
    reloadToUpdate: () => void calls.push('reload to update'),
    downloadUpdate: () => void calls.push('download update'),
    hideUpdate: () => void calls.push('hide update'),
  };
  return { ui, device, calls };
}

/** [R-197] A command context over a test core, as the app gives one: nothing selected, not editing, a recording UI (`calls`). */
export function commandContext(
  t: Pick<TestCore, 'ctx'>,
  over: Partial<CommandContext> = {},
): { ctx: CommandContext; calls: string[] } {
  const { ui, device, calls } = recordingUi();
  return {
    ctx: {
      core: t.ctx,
      undo: new UndoStack(),
      selection: [],
      editing: false,
      ui,
      device,
      loaded: NOTHING_LOADED,
      schema: () => loadSchema(t.ctx),
      ...over,
    },
    calls,
  };
}

/**
 * [VIEW-02] A start's seeding and repairs in one call: a new account gets its built-in views (ADR 083), then one repair
 * pass (ADR 057). The app runs them as two jobs, the list shown between them (ADR 181: `seedNewAccount` in `startJob`,
 * `maintenance` in the job after); tests that need both at once call this (R-249).
 */
export async function seedThenRepair(ctx: CoreContext, o: { created: boolean }): Promise<MaintenanceReport> {
  if (o.created) await seedNewAccount(ctx);
  return maintenance(ctx);
}

/** A task's own fields written in a step of the test's own: `updateTasksTx` on one task, no flags (R-355: tests alone wrote this way). */
export const updateTaskTx = (tx: Tx, ctx: CoreContext, id: string, patch: Omit<TaskPatch, 'status'>): Promise<void> =>
  updateTasksTx(tx, ctx, [id], patch, []);

/**
 * [CMD-21] [CMD-38] R-394: the forms of a time written alone, with the time each reads as, and forms that aren't one: the
 * picker's reader (`dates.test.ts`) and quick entry (`quick-entry.test.ts`) read this one list, so they can't drift apart.
 */
export const WRITTEN_TIMES: readonly (readonly [text: string, time: string])[] = [
  ['5pm', '17:00'],
  ['5 pm', '17:00'],
  ['5 p.m.', '17:00'],
  ['5a.m.', '05:00'],
  ['9:30', '09:30'],
  ['17:00', '17:00'],
  ['5:30 pm', '17:30'],
  ['noon', '12:00'],
];
export const NOT_TIMES: readonly string[] = ['25:00', '13pm', 'at 4', '5', 'midnight'];

/** [DATA-66] A sidebar group, made as *New sidebar group* makes one; its id. */
export async function sidebarGroup(t: Pick<TestCore, 'ctx'>, name: string): Promise<string> {
  let id = '';
  await inTx(t.ctx, async (tx) => void (id = await createSidebarGroup(tx, t.ctx, { name })));
  return id;
}

/** [DATA-42] The home time zone set as Settings → General sets it (a synced setting). */
export const homeZoneSet = (t: Pick<TestCore, 'ctx'>, zone: string): Promise<void> =>
  inTx(t.ctx, (tx) => setSettingTx(tx, t.ctx, HOME_TIME_ZONE_SETTING, zone)).then(() => undefined);

/** [TREE-13] Tasks moved to the Trash, as Delete moves them. */
export const trashed = async (t: TestCore, ...ids: string[]): Promise<void> =>
  void (await runOp(t, deleteTasks, { ids }));

/** [DATA-66] A view of your own, made as the app makes one, in `group` (or Saved views), in the sidebar unless `pinned` says not; its id. */
export async function sidebarView(
  t: Pick<TestCore, 'ctx' | 'schema'>,
  name: string,
  group: string | null = null,
  pinned = true,
): Promise<string> {
  const s = await t.schema();
  let id = '';
  await inTx(
    t.ctx,
    async (tx) =>
      void (id = await createView(tx, t.ctx, s, { name, filter: { all: [] }, sidebar_group_id: group, pinned })),
  );
  return id;
}

/** A test's whole line of the log, for tests of how the log's writes are ordered and kept, not of any line's words. */
export const testLine = (step: WakeStep, words?: string): LogLine =>
  logLine(step, words === undefined ? undefined : logDetail(words));

/**
 * [UI-81] Versions against the one installed (`latest`, `mine`, whether `latest` is newer): the app's check
 * (`updates.test.ts`) and the Mac release's (`scripts/lib/release.test.ts`) read this one table, so they can't
 * disagree about a version.
 */
export const NEWER_VERSIONS: readonly (readonly [latest: string, mine: string, newer: boolean])[] = [
  ['0.9.1', '0.9.0', true],
  ['0.10.0', '0.9.9', true],
  ['1.0.0', '0.99.99', true],
  ['0.9.0', '0.9.0', false],
  ['0.8.9', '0.9.0', false],
  ['01.0.0', '0.9.0', false], // a leading zero: not a version
  ['0.9', '0.9.0', false],
  ['0.9.1-beta', '0.9.0', false],
];

/** [AGENT-27] An operation a test runs as a write tool's step. */
export type TestOp = (tx: Tx, ctx: CoreContext, schema: Schema) => Promise<AgentStep | StepRefusal>;
const passOp: AgentStepOf<TestOp> = (tx, ctx, schema, op) => op(tx, ctx, schema);
/** [AGENT-27] A step table for tests: every write tool runs the operation the test passes as its input. */
export const TEST_STEPS: Readonly<Record<string, AgentStepOf<TestOp>>> = Object.fromEntries(
  AGENT_TOOLS.filter((t) => t.step).map((t) => [t.name, passOp]),
);

/**
 * [AGENT-27] An account as the agent's steps find it: made by this device (its built-in views), its home time zone
 * Europe/Berlin and the clock's too (so a test reads a task as `get_task` does), with the agent's runner over it,
 * core's own steps, started and settled.
 */
export async function agentAccount() {
  const t = createTestCore({ clock: fixedClock(FIXTURE_TODAY, 'Europe/Berlin') });
  await seedNewAccount(t.ctx);
  return { t, runner: await startedAgentRunner(t) };
}

/**
 * [AGENT-15] [AGENT-27] The agent's runner over `t` (or `o.storage` in its place), started and settled: core's own steps
 * unless `o.steps` (`TEST_STEPS`, a test's), its account's home time zone set to `o.zone` (Europe/Berlin unless given;
 * null leaves the account's as it is).
 */
export async function startedAgentRunner<S extends StepTable = typeof AGENT_STEPS>(
  t: Pick<TestCore, 'ctx' | 'storage'>,
  o: {
    storage?: StorageAdapter;
    warn?: (message: string, data?: unknown) => void;
    /** The runner's own lines: a test's, else heard by none (core's logger is `warn`, apart). */
    report?: RunnerReport;
    steps?: S;
    zone?: string | null;
  } = {},
): Promise<AgentRunner<S>> {
  if (o.zone !== null) await homeZoneSet(t, o.zone ?? 'Europe/Berlin');
  const runner = createAgentRunner<S>({
    storage: o.storage ?? t.storage,
    clock: t.ctx.clock,
    logger: { warn: o.warn ?? (() => {}) },
    report: o.report ?? (() => {}),
    ...(o.steps ? { steps: o.steps } : {}),
  });
  runner.start();
  await runner.settled();
  return runner;
}

/** [AGENT-27] A test's step: `update_task` renaming `id`, as a tool runs it, worded as the app's edit. */
export const renameStep =
  (id: string, title: string): TestOp =>
  async (tx, ctx, schema) => {
    await updateTasks(tx, ctx, schema, { ids: [id], patch: { title } });
    return { kind: 'changed', ids: [id], fields: ['title'], titles: [title] };
  };

/**
 * [AGENT-27] A runner with `TEST_STEPS` as the agent's service takes it, so a test can make its steps and serve the same
 * queue. Its writes are the test's operations, not core's: serve it only reads and `undo`.
 */
export const asServedRunner = (r: AgentRunner<typeof TEST_STEPS>): AgentRunner => r as unknown as AgentRunner;
