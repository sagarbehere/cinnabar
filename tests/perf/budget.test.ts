import { arch, platform } from 'node:os';
import { measuresBudgets } from '../../scripts/lib/machine-reach';
import { beforeAll, describe, expect, it } from 'vitest';
import { measure, measureOnEvolu, type EvoluWalks, type PerfResult } from './measure';
import { scaledTimeout } from '../../scripts/lib/load-limits';

// The budgets are defined for an M-series Mac (docs/spec/ui.md). Elsewhere (e.g. the Linux VPS) they
// are measured but not enforced, and nothing prints them (Q63 (b)). They run alone
// (`npm run test:perf`, in the full run only, ADR 051): measured beside other tests, they measure the load.
const onAppleSilicon = measuresBudgets({ platform: platform(), arch: arch() }); // ADR 205's amendment: the run's record says so

/** ADR 186 (D92): from 1,000 tasks to 10,000 a path may grow this many times: linear work about 10, quadratic about 100. */
const GROWTH = 25;

let result: PerfResult;
let small: PerfResult;
let onEvolu: EvoluWalks;
let smallOnEvolu: EvoluWalks;
beforeAll(async () => {
  result = await measure();
  small = await measure({ tasks: 1_000 });
  onEvolu = await measureOnEvolu({ tasks: 4_000 });
  smallOnEvolu = await measureOnEvolu({ tasks: 1_000 });
}, scaledTimeout(300_000));

describe('performance budget (10,000 tasks, depth 8)', () => {
  it('builds the dataset the budget describes', () => {
    expect(result.tasks).toBe(10_000);
    expect(result.deepest).toBe(7); // depths 0–7: eight levels
  });

  it.runIf(onAppleSilicon)('[UI-36] opening a view takes under 300 ms', () => {
    expect(result.openView).toBeLessThan(300);
  });

  it.runIf(onAppleSilicon)('[UI-37] typing into the filter re-queries in under 50 ms', () => {
    expect(result.filterRequery).toBeLessThan(50);
  });

  // ADR 200 decision 46 (E-21): ADR 186's 200 ms; 45 ms in Node on the Mac (2026-11-13), 769 dated tasks read, the plan full;
  // 105 ms with ADR 225's Today for 8 mornings (about 4,000 tasks a day, 2026-11-23), 90 ms with it in raw SQL.
  it.runIf(onAppleSilicon)(
    '[UI-108] planning the next 7 days’ reminders takes under 200 ms, and fills the plan',
    () => {
      expect(result.planReminders).toBeLessThan(200);
      expect(result.planned).toBe(60);
    },
  );
  // ADR 225 decision 2 (D181): a Today in raw SQL is read in the same one query, within the same budget.
  it.runIf(onAppleSilicon)('[UI-108] planning with Today’s filter in raw SQL takes under 200 ms too', () => {
    expect([result.planRemindersRawSql < 200, result.rawSqlSummaries]).toEqual([true, 7]);
  });
});

describe('growth with the list (ADR 186)', () => {
  // A ratio of two times on one machine, so it holds on any: a path that scans the list once per task grows ~100 times.
  it('[UI-36] [UI-37] [PROP-20] [UI-108] from 1,000 tasks to 10,000, opening a view, re-querying a filter, loading the schema, a Clear on every task and planning reminders each grow at most 25 times', () => {
    for (const path of ['openView', 'filterRequery', 'loadSchema', 'selectionClear', 'planReminders'] as const)
      expect(result[path] / small[path], path).toBeLessThan(GROWTH);
  });
  // B-85: on Evolu's tables, where the Trash's walk, comparing each child with its parent's row joined by id, grew 13
  // times from 1,000 tasks to 4,000 (under 2 since); 8 is twice linear, and a first read each, as Evolu keeps what it
  // loaded. The walk below every top-level task is a scale check: it stayed linear before the fix too.
  it('[UI-63] [TREE-16] on Evolu, from 1,000 tasks to 4,000, walking below every top-level task and listing a Trash of every task each grow at most 8 times', () => {
    for (const path of ['below', 'listTrash'] as const)
      expect(onEvolu[path] / smallOnEvolu[path], path).toBeLessThan(8);
  });
});
