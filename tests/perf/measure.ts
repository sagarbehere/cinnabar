// Measures the two budgeted paths on the large dataset ([UI-36], [UI-37]).
import { parseFilter } from '../../packages/filter/src/index';
import { createContext } from '../../packages/core/src/context';
import { displayOutline, loadDisplayRows } from '../../packages/core/src/display';
import { loadSchema, queryOutline } from '../../packages/core/src/query';
import { builtinViewId, ensureBuiltinViews, getView } from '../../packages/core/src/views';
import { createSqliteAdapter } from '../../packages/storage/src/sqlite-adapter';
import { loadLargeDataset } from './dataset';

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
}

const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] as number;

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
  const storage = createSqliteAdapter();
  const ctx = createContext({ storage, device: 'bench', clock: { now: () => '2026-09-27T09:00:00.000Z', today: () => '2026-09-27' }, logger: { warn: () => {} } });
  const { deepest } = await loadLargeDataset(storage, { tasks });
  await ensureBuiltinViews(ctx);
  const schema = await loadSchema(ctx);
  const today = await getView(ctx, builtinViewId(ctx, 'today'));

  let todayCount = 0;
  const openView = await time(runs, async () => {
    const outline = await displayOutline(ctx, schema, today.filter, 'context');
    todayCount = outline.count;
    await loadDisplayRows(ctx, schema, outline.items.slice(0, 60));
  });
  const loadSchemaMs = await time(Math.max(3, Math.floor(runs / 3)), () => loadSchema(ctx));

  // Typing a filter one character at a time; each prefix that parses re-queries.
  const typed = 'open & priority >= P2 & estimate < 60m & #work';
  const prefixes = Array.from({ length: typed.length }, (_, i) => typed.slice(0, i + 1)).filter((p) => parseFilter(p, schema.filter).ok);
  const perKeystroke: number[] = [];
  for (const prefix of prefixes) {
    perKeystroke.push(
      await time(3, async () => {
        const r = parseFilter(prefix, schema.filter);
        if (r.ok) await queryOutline(ctx, schema, { filter: r.filter });
      }),
    );
  }
  storage.close();
  return { tasks, deepest, openView, loadSchema: loadSchemaMs, filterRequery: Math.max(...perKeystroke), todayCount };
}
