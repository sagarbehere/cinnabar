import fc from 'fast-check';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeFilterArb } from '../../packages/filter/src/arbitraries';
import { compileFilter, evaluateFilter, parseFilter } from '../../packages/filter/src/index';
import { createContext, type CoreContext } from '../../packages/core/src/context';
import { loadSchema, queryTasks, type Schema } from '../../packages/core/src/query';
import { builtinViewId, ensureBuiltinViews, getView } from '../../packages/core/src/views';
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
    for (const key of ['inbox', 'today', 'upcoming', 'this_week', 'anytime', 'someday', 'logbook', 'all']) {
      result[key] = await ids((await getView(ctx, builtinViewId(ctx, key))).filter);
    }
    const today = ['car-insurance', 'electrician', 'evolu-spike', 'force-quit', 'headless', 'invoice', 'ios-test', 'property-tax', 'raw-sql', 'relay', 'storage-pressure'];
    expect(result).toEqual({
      // Open tasks in the Inbox with nothing decided yet (ADR 019, ADR 020).
      inbox: ['printer-paper', 'standing-desk'],
      today, // 11, as in the Today mock; the overdue "Send invoice" is included
      upcoming: ['tax-return', 'water-purifier'],
      this_week: today, // Mon 21 – Sun 27 September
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
    const allowed = /^(\.{1,2}\/|@cmtodo\/filter$|@cmtodo\/storage\/adapter$|fractional-indexing$)/;
    for (const file of files) {
      for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s+'([^']+)'/g)) {
        expect(spec, `${file} imports ${spec}`).toMatch(allowed);
      }
    }
    const pkg = JSON.parse(readFileSync('packages/core/package.json', 'utf8')) as { dependencies: Record<string, string> };
    expect(Object.keys(pkg.dependencies).some((d) => d.startsWith('@evolu/'))).toBe(false);
  });
});
