// Measures the two budgeted paths on the large dataset ([UI-36], [UI-37]).
import { parseFilter } from '../../packages/filter/src/index';
import { displayOutline, loadDisplayRows } from '../../packages/core/src/display';
import { descendantsOfAll, loadSchema, propertyByKey, queryTasks } from '../../packages/core/src/query';
import { queryOutline } from '../../packages/core/src/outline';
import { exportData } from '../../packages/core/src/export';
import { importData } from '../../packages/core/src/operations/import';
import { deleteTasks } from '../../packages/core/src/operations/tasks';
import { setPropertyValue } from '../../packages/core/src/operations/task-lists';
import { listTrash } from '../../packages/core/src/trash';
import { inTx } from '../../packages/core/src/tx';
import { seedNewAccount, getView } from '../../packages/core/src/views';
import { builtinViewId } from '../../packages/core/src/ids';
import { seedLarge } from '../../packages/core/src/seed';
import { upcomingReminders } from '../../packages/core/src/reminders';
import { median } from '../../scripts/lib/stats';
import { createTestCore, fixedClock, openTestCore, writtenElsewhere } from '../../packages/core/src/testing';

export interface PerfResult {
  tasks: number;
  deepest: number;
  /** Median ms to open Today: outline of matches and ancestors, context layout, and full rows for the first screen (60 rows). */
  openView: number;
  /** Median ms to reload the schema (properties, titles, ancestors), e.g. after a property change. */
  loadSchema: number;
  /** Worst (over keystrokes) median ms to re-query while typing: parse + compile + outline query. */
  filterRequery: number;
  todayCount: number;
  /** ms for one step over every task: a multi-select's Clear (B-98), timed once, as the step writes. */
  selectionClear: number;
  /** [UI-108] Median ms to plan the next 7 days' reminders, and how many it planned. */
  planReminders: number;
  planned: number;
  /** [UI-108] ADR 225: the same with Today's filter in raw SQL (D181: the same one query). */
  planRemindersRawSql: number;
  /** Its morning summaries: 7, so the raw-SQL Today was read and judged (review F5 of ea1e4c4). */
  rawSqlSummaries: number;
}

async function time(runs: number, fn: () => Promise<unknown>): Promise<number> {
  await fn(); // warm up
  const samples: number[] = [];
  for (let i = 0; i < runs; i++) {
    const start = performance.now();
    await fn();
    samples.push(performance.now() - start);
  }
  return median(samples);
}

export async function measure({ tasks = 10_000, runs = 15 } = {}): Promise<PerfResult> {
  const t = createTestCore({ device: 'bench', clock: fixedClock() });
  const { ctx, storage } = t;
  const { deepest } = await seedLarge(storage, { tasks });
  await seedNewAccount(ctx);
  const schema = await loadSchema(ctx);
  const today = await getView(ctx, builtinViewId(ctx, 'today'));

  let todayCount = 0;
  const openView = await time(runs, async () => {
    const outline = await displayOutline(ctx, schema, today.filter, 'context');
    todayCount = outline.count;
    await loadDisplayRows(ctx, schema, outline.items.slice(0, 60));
  });
  const loadSchemaMs = await time(Math.max(3, Math.floor(runs / 3)), () => loadSchema(ctx));
  let planned = 0;
  const planRemindersMs = await time(
    runs,
    async () => void (planned = (await upcomingReminders(ctx, schema, { morning: true })).reminders.length),
  );
  // ADR 225 (D181): Today's filter as raw SQL, judged by SQL in the same query as any other
  await writtenElsewhere(t, 'view', today.id, {
    filter: JSON.stringify({
      sql: "status = 'open' AND (do_date <= :today OR due_date <= :today OR deadline <= :today)",
    }),
  });
  const planRemindersRawSql = await time(runs, () => upcomingReminders(ctx, schema, { morning: true }));
  const rawSqlSummaries = (await upcomingReminders(ctx, schema, { morning: true })).reminders.filter(
    (r) => r.opens.kind === 'today',
  ).length;

  // Typing a filter one character at a time; each prefix that parses re-queries.
  const typed = 'open & priority >= P2 & estimate < 60m & #work';
  const prefixes = Array.from({ length: typed.length }, (_, i) => typed.slice(0, i + 1)).filter(
    (p) => parseFilter(p, schema.filter).ok,
  );
  const perKeystroke: number[] = [];
  for (const prefix of prefixes) {
    perKeystroke.push(
      await time(3, async () => {
        const r = parseFilter(prefix, schema.filter);
        if (r.ok) await queryOutline(ctx, schema, { filter: r.filter });
      }),
    );
  }
  // B-98: a step over every task selected, a multi-select's Clear: a read per task, or a scan of the step's writes per
  // task, made it grow with the square of the selection (58 s at 10,000 in the browser)
  const context = propertyByKey(schema, 'context', { flagged: false }).id;
  const all = (
    await storage.query<{ id: string }>({
      sql: 'SELECT id FROM task WHERE isDeleted IS NOT 1 AND purged_at IS NULL',
      params: [],
    })
  ).map((r) => r.id);
  const cleared = performance.now();
  await inTx(ctx, (tx) => setPropertyValue(tx, ctx, schema, { ids: all, id: context, value: null }));
  const selectionClear = performance.now() - cleared;
  storage.close();
  return {
    tasks,
    deepest,
    openView,
    loadSchema: loadSchemaMs,
    filterRequery: Math.max(...perKeystroke),
    todayCount,
    selectionClear,
    planReminders: planRemindersMs,
    planned,
    planRemindersRawSql,
    rawSqlSummaries,
  };
}

/** What `measureOnEvolu` times, each a first read (Evolu answers a repeated query from what it loaded). */
export interface EvoluWalks {
  /** ms for every live task below each top-level task (`descendantsOfAll`): a scale check of the live walk, which stayed linear before B-85's fix too. */
  below: number;
  /** ms to list the Trash once every task is in it, a branch per top-level task ([UI-63]; read at every refresh). */
  listTrash: number;
}

/**
 * B-85: the walks down the tree on Evolu's own tables, the large dataset imported. The Trash's walk, a step whose condition compared the child with its parent's row, joined by id (`c.deleted_at IS pt.deleted_at`),
 * grew quadratically on Evolu where the stand-in's plan stayed linear: a Trash of 10,000 took 6.8 s in the app and
 * 20 ms on the stand-in. So these are timed on Evolu.
 */
export async function measureOnEvolu({ tasks }: { tasks: number }): Promise<EvoluWalks> {
  const from = createTestCore({ device: 'bench', clock: fixedClock() });
  await seedLarge(from.storage, { tasks });
  const text = JSON.stringify(await exportData(from.ctx));
  from.storage.close();
  const { ctx } = await openTestCore({ adapter: 'evolu', device: 'bench', clock: fixedClock() });
  await inTx(ctx, async (tx) => void (await importData(tx, ctx, { text, mode: 'empty' })));
  const schema = await loadSchema(ctx);
  const tops = (await queryTasks(ctx, schema)).filter((t) => t.parent_id === null).map((t) => t.id);
  const timed = async (fn: () => Promise<unknown>) => {
    const start = performance.now();
    await fn();
    return performance.now() - start;
  };
  const below = await timed(() => descendantsOfAll(ctx, tops));
  await inTx(ctx, async (tx) => void (await deleteTasks(tx, ctx, schema, { ids: tops })));
  return { below, listTrash: await timed(() => listTrash(ctx)) };
}
