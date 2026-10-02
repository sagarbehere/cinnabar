// Test support for core (not exported from index.ts): an in-memory SQLite adapter with a fixed clock.
import type { TaskRow } from '@cinnabar/filter';
import type { Row, TableName } from '@cinnabar/storage/adapter';
import { createSqliteAdapter, type SqliteAdapter } from '@cinnabar/storage/sqlite';
import { createContext, type Clock, type CoreContext } from './context';
import { getTask, loadSchema, queryTasks, type Schema } from './query';
import { createPropertyTx, createTaskTx, inTx, type NewTask } from './tasks';

export const TODAY = '2026-09-27';

/** Today is Sun 27 Sep 2026; each `now()` call advances one second. */
export function testClock(start = Date.UTC(2026, 8, 27, 9, 0, 0)): Clock {
  let t = start;
  return { now: () => new Date((t += 1000)).toISOString(), today: () => TODAY };
}

export interface TestCore {
  ctx: CoreContext;
  storage: SqliteAdapter;
  warnings: string[];
  schema(): Promise<Schema>;
  /** Creates a task and returns its id. */
  task(input: NewTask): Promise<string>;
}

export function createTestCore(o: { device?: string; nodeId?: string; clock?: Clock } = {}): TestCore {
  const clock = o.clock ?? testClock();
  const storage = createSqliteAdapter({ now: clock.now, ...(o.nodeId ? { nodeId: o.nodeId } : {}) });
  const warnings: string[] = [];
  const ctx = createContext({ storage, device: o.device ?? 'mac-studio', clock, logger: { warn: (m) => warnings.push(m) } });
  const schema = () => loadSchema(ctx);
  return {
    ctx,
    storage,
    warnings,
    schema,
    task: async (input) => {
      const s = await schema();
      let id = '';
      await inTx(ctx, async (tx) => {
        id = await createTaskTx(tx, ctx, s, input);
      });
      return id;
    },
  };
}

/** Adds the properties from the Paper mocks: priority, energy, estimate, context. */
export async function addMockProperties(t: TestCore): Promise<void> {
  const defs = [
    { key: 'priority', name: 'Priority', type: 'select' as const, options: ['P1', 'P2', 'P3', 'P4'].map((label) => ({ label })), showAsChip: true },
    { key: 'energy', name: 'Energy', type: 'select' as const, options: ['high', 'medium', 'low'].map((label) => ({ label })) },
    { key: 'estimate', name: 'Estimate', type: 'duration' as const, showAsChip: true },
    { key: 'context', name: 'Context', type: 'multi_select' as const, options: ['Laptop', 'Phone', 'Errand'].map((label) => ({ label })) },
  ];
  for (const d of defs) {
    const s = await t.schema();
    await inTx(t.ctx, async (tx) => {
      await createPropertyTx(tx, t.ctx, s, d);
    });
  }
}

export const optionId = (schema: Schema, key: string, label: string): string => {
  const o = schema.properties.find((p) => p.key === key)?.options.find((x) => x.label === label);
  if (!o) throw new Error(`no option ${key}=${label}`);
  return o.id;
};

// Reading back what a test did (docs/architecture.md §2, ADR 049): through core's reads, as the app
// reads. `storedRows` is the one exception, for the rules that are about rows themselves.

/** Every live task, decoded as the app reads it, in stored order ((order_key, id)). */
export async function liveTasks(t: TestCore): Promise<TaskRow[]> {
  return queryTasks(t.ctx, await t.schema());
}

/** A live task by id, as the app reads it. */
export async function readTask(t: TestCore, id: string): Promise<TaskRow> {
  const row = await getTask(t.ctx, await t.schema(), id);
  if (!row) throw new Error(`no live task ${id}`);
  return row;
}

/** The titles of a task's live subtasks (or the top-level tasks), in stored order. */
export async function childTitles(t: TestCore, parentId: string | null): Promise<string[]> {
  return (await liveTasks(t)).filter((r) => (r.parent_id ?? null) === parentId).map((r) => String(r.title));
}

/** The one live task with this title. */
export async function taskByTitle(t: TestCore, title: string): Promise<TaskRow> {
  const found = (await liveTasks(t)).filter((r) => r.title === title);
  if (found.length !== 1) throw new Error(`${found.length} live tasks titled “${title}”`);
  return found[0] as TaskRow;
}

/**
 * Stored rows, deleted ones included, ordered by id: only for the rules that are about rows
 * themselves ([DATA-20]–[DATA-25]: one row per value or tag, derived row ids, reuse; the write rules
 * of docs/architecture.md §4: row identity, lifecycle columns, convergence; and stored columns no read
 * exposes, such as [PROP-10]'s `orphaned`), which no read can show. The
 * owner's choice, 2026-10-02 (ADR 049). Every other check reads through core.
 */
export async function storedRows(t: TestCore, table: TableName, where: Partial<Record<'id' | 'task_id' | 'property_id', string>> = {}): Promise<Row[]> {
  const keys = Object.keys(where) as (keyof typeof where)[];
  const clause = keys.length ? ` WHERE ${keys.map((k) => `${k} = ?`).join(' AND ')}` : '';
  return t.storage.query({ sql: `SELECT * FROM ${table}${clause} ORDER BY id`, params: keys.map((k) => where[k] as string) });
}
