import fc from 'fast-check';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { makeFilterArb } from '../../packages/filter/src/arbitraries';
import { compileFilter, evaluateFilter, parseFilter } from '../../packages/filter/src/index';
import type { CoreContext } from '../../packages/core/src/context';
import { loadSchema, queryTasks, type Schema, type TaskQuery } from '../../packages/core/src/query';
import { seedNewAccount, getView } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import { coreOn, fixedClock, storedRows } from '../../packages/core/src/testing';
import { createSqliteAdapter } from '../../packages/storage/src/sqlite-adapter';
import { FIXTURE_TASKS, hasTasks, seedFixture, seedLarge, type Seeded } from '../../packages/core/src/seed';
import { FIXTURE_TODAY } from '../../packages/filter/src/testing';

let ctx: CoreContext;
let schema: Schema;
let seeded: Seeded;
const makeCtx = (today: string) => {
  const storage = createSqliteAdapter({ now: () => '2026-09-27T09:00:00.000Z' });
  return coreOn(storage, {}, fixedClock(today)).ctx;
};

beforeAll(async () => {
  ctx = makeCtx(FIXTURE_TODAY);
  seeded = await seedFixture(ctx.storage);
  await seedNewAccount(ctx);
  schema = await loadSchema(ctx);
});

type Filter = NonNullable<TaskQuery['filter']>;
const ids = async (filter: Filter) => (await queryTasks(ctx, schema, { filter })).map((r) => r.id).sort();
/** The fixture's readable names of the tasks a filter matches. */
const names = async (filter: Filter) => (await queryTasks(ctx, schema, { filter })).map((r) => seeded.nameOf(r.id) ?? `unnamed ${r.id}`).sort();

describe('built-in views on the fixture', () => {
  it('[VIEW-09] each built-in filter returns exactly the tasks its definition describes', async () => {
    const result: Record<string, string[]> = {};
    for (const key of ['inbox', 'today', 'upcoming', 'anytime', 'someday', 'logbook', 'all']) {
      result[key] = await names((await getView(ctx, builtinViewId(ctx, key))).filter);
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
      all: FIXTURE_TASKS.filter((x) => !x.deleted).map((x) => x.name).sort(), // [VIEW-15] every task
    });
  });
});

describe('filters on the fixture', () => {
  it('[FILT-13] compiled SQL returns the same tasks as the reference evaluator', async () => {
    const rows = await queryTasks(ctx, schema);
    const arb = makeFilterArb(schema.filter.properties, FIXTURE_TASKS.map((t) => seeded.idOf(t.name)), { sql: false });
    await fc.assert(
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
    const earlierSeed = await seedFixture(earlier.storage);
    const earlierSchema = await loadSchema(earlier);
    expect((await queryTasks(earlier, earlierSchema, { filter: r.filter })).map((x) => earlierSeed.nameOf(x.id))).toEqual(['invoice']);
  });
});

describe('a parent cycle synced in, before maintenance() repairs it', () => {
  it('[FILT-13] [TREE-08] compiled `under:` returns the same tasks as the reference evaluator', async () => {
    const looped = makeCtx(FIXTURE_TODAY);
    const seed = await seedFixture(looped.storage);
    // Two devices' legal moves, together a loop: Evolu spike under its own subtask iOS persistence test.
    await looped.storage.mutate([{ type: 'update', table: 'task', id: seed.idOf('evolu-spike'), values: { parent_id: seed.idOf('ios-test') } }]);
    const s = await loadSchema(looped);
    const rows = await queryTasks(looped, s);
    for (const name of ['todo-app', 'evolu-spike', 'ios-test', 'force-quit']) {
      const filter = { under: seed.idOf(name) };
      const compiled = (await queryTasks(looped, s, { filter })).map((r) => r.id).sort();
      expect(compiled, name).toEqual(rows.filter((r) => evaluateFilter(filter, r, s.compile)).map((r) => r.id).sort());
    }
    const arb = makeFilterArb(s.filter.properties, FIXTURE_TASKS.map((t) => seed.idOf(t.name)), { sql: false });
    await fc.assert(
      fc.asyncProperty(arb, async (filter) => {
        const expected = rows.filter((r) => evaluateFilter(filter, r, s.compile)).map((r) => r.id).sort();
        expect((await queryTasks(looped, s, { filter })).map((r) => r.id).sort()).toEqual(expected);
      }),
      { numRuns: 300 },
    );
  });
});

describe('architecture', () => {
  it('[SYNC-01] core imports only the storage interface, never Evolu or a concrete adapter', () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (p.endsWith('.ts') && !p.endsWith('.test.ts') && !p.endsWith('/testing.ts') && !p.includes('/seed/')) files.push(p); // test support (ADR 050)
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
  // Pattern G and ADR 050: the seed datasets are built through core's own Tx functions, so they must
  // pass every check the app's own data passes.
  const datasets = [['fixture', (st: CoreContext['storage']) => seedFixture(st)], ['large', (st: CoreContext['storage']) => seedLarge(st, { tasks: 500 })]] as const;

  it('every seeded row is what core writes: valid order keys and statuses, created_at, a deleted task has deleted_at', async () => {
    const { generateKeyBetween } = await import('fractional-indexing');
    const { STATUS_VALUES } = await import('../../packages/filter/src/fields');
    for (const [name, seed] of datasets) {
      const c = makeCtx(FIXTURE_TODAY);
      await seed(c.storage);
      // Stored columns no read exposes ([DATA-37] deleted_at with isDeleted): the storedRows exception (ADR 049).
      const rows = (await storedRows(coreOn(c.storage, {}), 'task')).sort((a, b) => (String(a.order_key) < String(b.order_key) ? -1 : 1));
      for (const r of rows) {
        expect(STATUS_VALUES, `${name}: status of ${r.id}`).toContain(r.status);
        expect(r.created_at, `${name}: created_at of ${r.id}`).toEqual(expect.any(String));
        if (r.isDeleted === 1) expect(r.deleted_at, `${name}: deleted_at of ${r.id}`).toEqual(expect.any(String));
        // Made before it was completed or deleted (review F1: the seed's clock once made them after).
        if (r.completed_at) expect(String(r.completed_at) >= String(r.created_at), `${name}: ${r.id} completed before it was made`).toBe(true);
        if (r.deleted_at) expect(String(r.deleted_at) >= String(r.created_at), `${name}: ${r.id} deleted before it was made`).toBe(true);
      }
      const byParent = new Map<string | null, string[]>();
      for (const r of rows.filter((x) => x.isDeleted !== 1)) {
        const { parent_id: parent, order_key: key } = r;
        if (typeof key !== 'string' || (parent !== null && typeof parent !== 'string')) throw new Error(`${name}: ${r.id} has an order_key or parent_id that isn’t text`);
        byParent.set(parent, [...(byParent.get(parent) ?? []), key]);
      }
      for (const keys of byParent.values()) {
        // Inserting before the first, between each pair and after the last must all work.
        for (let i = 0; i <= keys.length; i++) expect(() => generateKeyBetween(keys[i - 1] ?? null, keys[i] ?? null), `${name}: key at ${i}`).not.toThrow();
      }
    }
  });

  it('a seed task with an option the property doesn’t have is an error, not a stored label (review F2)', async () => {
    const { createSeeder } = await import('../../packages/core/src/seed/build');
    const seeder = createSeeder(makeCtx(FIXTURE_TODAY).storage, 'typo');
    await seeder.properties();
    await expect(seeder.task({ name: 'x', title: 'x', props: { priority: 'P9' } })).rejects.toThrow('no option “P9” for priority');
  });

  it('seeding is deterministic: two runs give identical rows', async () => {
    for (const [name, seed] of datasets) {
      const dump = async () => {
        const c = makeCtx(FIXTURE_TODAY);
        await seed(c.storage);
        return storedRows(coreOn(c.storage, {}), 'task');
      };
      expect(await dump(), name).toEqual(await dump());
    }
  });
});

describe('dev seeding (ADR 050)', () => {
  it('fills only an empty database: hasTasks tells the two apart', async () => {
    const fresh = makeCtx(FIXTURE_TODAY);
    expect(await hasTasks(fresh.storage)).toBe(false);
    expect(await hasTasks(ctx.storage)).toBe(true);
  });
});
