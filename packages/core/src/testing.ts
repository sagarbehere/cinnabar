// Test support for core (not exported from index.ts): an in-memory SQLite adapter with a fixed clock.
import { createSqliteAdapter, type SqliteAdapter } from '@cinnabar/storage/sqlite';
import { createContext, type Clock, type CoreContext } from './context';
import { loadSchema, type Schema } from './query';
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
