import { arch, platform } from 'node:os';
import { beforeAll, describe, expect, it } from 'vitest';
import { measure, type PerfResult } from './measure';

// The budgets are defined for an M-series Mac (docs/spec/ui.md). Elsewhere (e.g. the Linux VPS) they
// are measured but not enforced, and nothing prints them (Q63 (b)); `npm run bench` warns on regressions. They run alone
// (`npm run test:perf`, in the full run only, ADR 051): measured beside other tests, they measure the load.
const onAppleSilicon = platform() === 'darwin' && arch() === 'arm64';

let result: PerfResult;
beforeAll(async () => {
  result = await measure();
}, 120_000);

describe('performance budget (10,000 tasks, depth 8)', () => {
  it('builds the dataset the budget describes', () => {
    expect(result.tasks).toBe(10_000);
    expect(result.deepest).toBe(7); // depths 0–7: eight levels
  });

  it.runIf(onAppleSilicon)('[UI-36] opening a view takes under 150 ms', () => {
    expect(result.openView).toBeLessThan(150);
  });

  it.runIf(onAppleSilicon)('[UI-37] typing into the filter re-queries in under 50 ms', () => {
    expect(result.filterRequery).toBeLessThan(50);
  });
});
