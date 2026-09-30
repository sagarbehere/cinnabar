import fc from 'fast-check';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeFilterArb } from '../../packages/filter/src/arbitraries';
import { compileFilter, evaluateFilter, parseFilter } from '../../packages/filter/src/index';
import { createContext, type CoreContext } from '../../packages/core/src/context';
import { loadSchema, queryTasks, type Schema } from '../../packages/core/src/query';
import { builtinViewId, ensureBuiltinViews, getView } from '../../packages/core/src/views';
import type { MutationOp } from '../../packages/storage/src/adapter';
import { createSqliteAdapter } from '../../packages/storage/src/sqlite-adapter';
import { FIXTURE_TASKS, FIXTURE_TODAY, loadFixture } from '../fixtures/dataset';

let ctx: CoreContext;
let schema: Schema;
const makeCtx = (today: string) => {
  const storage = createSqliteAdapter({ now: () => '2026-09-27T09:00:00.000Z' });
  return createContext({ storage, device: 'mac-studio', clock: { now: () => '2026-09-27T09:00:00.000Z', today: () => today }, logger: { warn: () => {} } });
};

beforeAll(async () => {
  ctx = makeCtx(FIXTURE_TODAY);
  await loadFixture(ctx.storage);
  await ensureBuiltinViews(ctx);
  schema = await loadSchema(ctx);
});

const ids = async (filter: Parameters<typeof queryTasks>[2]['filter']) => (await queryTasks(ctx, schema, { filter })).map((r) => r.id).sort();

describe('built-in views on the fixture', () => {
  it('[VIEW-09] each built-in filter returns exactly the tasks its definition describes', async () => {
    const result: Record<string, string[]> = {};
    for (const key of ['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook', 'all']) {
      result[key] = await ids((await getView(ctx, builtinViewId(ctx, key))).filter);
    }
    const today = ['car-insurance', 'electrician', 'evolu-spike', 'force-quit', 'headless', 'invoice', 'ios-test', 'property-tax', 'raw-sql', 'relay', 'storage-pressure'];
    expect(result).toEqual({
      // Open tasks in the Inbox with nothing decided yet (ADR 019, ADR 020).
      inbox: ['printer-paper', 'standing-desk'],
      today, // 11, as in the Today mock; the overdue "Send invoice" is included
      upcoming: ['tax-return', 'water-purifier'],
      anytime: ['finances', 'home', 'photo-library', 'printer-paper', 'receipts', 'standing-desk', 'todo-app'], // Inbox tasks too (ADR 020)
      someday: ['learn-rust'],
      logbook: ['dentist', 'gym', 'vue-wrapper'],
      all: FIXTURE_TASKS.filter((x) => !x.deleted).map((x) => x.id).sort(), // [VIEW-15] every task
    });
  });
});

describe('filters on the fixture', () => {
  it('[FILT-13] compiled SQL returns the same tasks as the reference evaluator', async () => {
    const rows = await queryTasks(ctx, schema);
    const arb = makeFilterArb(schema.filter.properties, FIXTURE_TASKS.map((t) => t.id), { sql: false });
    fc.assert(
      fc.asyncProperty(arb, async (filter) => {
        const expected = rows.filter((r) => evaluateFilter(filter, r, schema.compile)).map((r) => r.id).sort();
        expect(await ids(filter)).toEqual(expected);
      }),
      { numRuns: 1500 },
    );
  });

  it('[DATA-03] "today" is the device’s local date, bound as a parameter, never computed in SQL', async () => {
    const r = parseFilter('open & do <= today', schema.filter);
    if (!r.ok) throw new Error(r.error.message);
    const compiled = compileFilter(r.filter, schema.compile);
    expect(compiled.sql).not.toMatch(/now|current_date|date\(|julianday|strftime/i);
    expect(compiled.params).toContain('2026-09-28');
    // Same data, a device whose local date is three days earlier: fewer tasks are due.
    const earlier = makeCtx('2026-09-24');
    await loadFixture(earlier.storage);
    const earlierSchema = await loadSchema(earlier);
    expect((await queryTasks(earlier, earlierSchema, { filter: r.filter })).map((x) => x.id)).toEqual(['invoice']);
  });
});

describe('architecture', () => {
  it('[SYNC-01] core imports only the storage interface, never Evolu or a concrete adapter', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith('/testing.ts')) files.push(p);
      }
    };
    walk('packages/core/src');
    const allowed = /^(\.{1,2}\/|@cinnabar\/filter$|@cinnabar\/storage\/adapter$|fractional-indexing$|chrono-node$)/; // chrono-node: dates for quick entry (ADR 039)
    for (const file of files) {
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s+'([^']+)'/g)) {
        expect(spec, `${file} imports ${spec}`).toMatch(allowed);
      }
    }
    const pkg = JSON.parse(readFileSync('packages/core/package.json', 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).some((d) => d.startsWith('@evolu/'))).toBe(false);
  });
});

describe('test data', () => {
  // Pattern G from the 2026-09-28 bug review: data written by hand, not by the app, broke the first
  // feature that inserted between two tasks. The fixture and the large dataset must be data the
  // app could have written itself.
  it('the fixture and the large dataset have valid order keys and statuses', async () => {
    const { generateKeyBetween } = await import('fractional-indexing');
    const { STATUS_VALUES } = await import('../../packages/filter/src/fields');
    const { loadLargeDataset } = await import('../perf/dataset');
    for (const [name, load] of [['fixture', loadFixture], ['large', (s: CoreContext['storage']) => loadLargeDataset(s, { tasks: 500 })]] as const) {
      const c = makeCtx(FIXTURE_TODAY);
      await load(c.storage);
      const rows = await c.storage.query<{ id: string; parent_id: string | null; order_key: string; status: string }>({
        sql: 'SELECT id, parent_id, order_key, status FROM task WHERE isDeleted IS NOT 1 ORDER BY parent_id, order_key', params: [],
      });
      for (const r of rows) expect(STATUS_VALUES, `${name}: status of ${r.id}`).toContain(r.status);
      const byParent = new Map<string | null, string[]>();
      for (const r of rows) byParent.set(r.parent_id, [...(byParent.get(r.parent_id) ?? []), r.order_key]);
      for (const keys of byParent.values()) {
        // Inserting before the first, between each pair and after the last must all work.
        for (let i = 0; i <= keys.length; i++) expect(() => generateKeyBetween(keys[i - 1] ?? null, keys[i] ?? null), `${name}: key at ${i}`).not.toThrow();
      }
    }
  });

  it('every row the fixture and the large dataset write says it isn’t deleted, as the app’s own inserts do', async () => {
    const { loadLargeDataset } = await import('../perf/dataset');
    for (const [name, load] of [['fixture', loadFixture], ['large', (s: CoreContext['storage']) => loadLargeDataset(s, { tasks: 500 })]] as const) {
      const c = makeCtx(FIXTURE_TODAY);
      const written: MutationOp[] = [];
      const mutate = c.storage.mutate.bind(c.storage);
      c.storage.mutate = (ops) => (written.push(...ops), mutate(ops));
      await load(c.storage);
      for (const op of written) if (op.type === 'insert') expect(op.values, `${name}: ${op.table}`).toHaveProperty('isDeleted');
    }
  });
});
