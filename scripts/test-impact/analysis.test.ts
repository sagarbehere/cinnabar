import { describe, expect, it } from 'vitest';
import { checkEscapes, flakyTests, onlyDocsChanged, passedFullRuns } from './analysis';
import type { RunRecord, TestResult } from './runlog';

const res = (id: string, status: TestResult['status'], project = 'chromium'): TestResult => ({ id, title: id, project, status, duration: 1000 });
const run = (r: Partial<RunRecord>): RunRecord =>
  ({ at: '2026-10-01T10:00:00Z', machine: 'mac', tier: 'full', tree: 't1', commit: 'c1', seconds: 60, budget: 360, results: [], failedSteps: [], ...r });

describe('escapes and flaky tests (ADR 042, A and C)', () => {
  const fast = run({ tier: 'fast', at: '2026-10-01T09:00:00Z', mode: 'some', chosen: { tests: ['tests/e2e/a.spec.ts:5'], files: ['tests/e2e/b.spec.ts'] } });

  it('a failed test the fast run didn’t choose is an escape; chosen ones failing only in WebKit are reported apart', () => {
    const full = run({ results: [res('tests/e2e/a.spec.ts:5', 'failed', 'webkit'), res('tests/e2e/b.spec.ts:9', 'failed'), res('tests/e2e/c.spec.ts:3', 'failed'), res('tests/e2e/c.spec.ts:3', 'failed', 'webkit')] });
    const e = checkEscapes(full, [fast]);
    expect(e.noFastRun).toBe(false);
    expect(e.escapes.map((x) => x.id)).toEqual(['tests/e2e/c.spec.ts:3']);
    expect(e.webkitOnly.map((x) => x.id)).toEqual(['tests/e2e/a.spec.ts:5']);
  });

  it('a fast run that ran everything has no escapes; a commit nobody fast-ran is noted', () => {
    const full = run({ results: [res('tests/e2e/c.spec.ts:3', 'failed')] });
    expect(checkEscapes(full, [{ ...fast, mode: 'all' }]).escapes).toEqual([]);
    expect(checkEscapes(full, [{ ...fast, tree: 'other' }]).noFastRun).toBe(true);
  });

  it('flaky: failed and passed on the same code (same tree), within the period', () => {
    const now = new Date('2026-10-02T00:00:00Z');
    const runs = [
      run({ results: [res('tests/e2e/a.spec.ts:5', 'failed'), res('tests/e2e/b.spec.ts:9', 'failed')] }),
      run({ at: '2026-10-01T11:00:00Z', results: [res('tests/e2e/a.spec.ts:5', 'passed')] }),
      run({ tree: 't2', results: [res('tests/e2e/b.spec.ts:9', 'passed')] }), // other code: not flaky
      run({ at: '2026-08-01T00:00:00Z', tree: 't3', results: [res('tests/e2e/d.spec.ts:1', 'failed')] }),
      run({ at: '2026-08-01T00:00:01Z', tree: 't3', results: [res('tests/e2e/d.spec.ts:1', 'passed')] }), // too old
    ];
    expect(flakyTests(runs, now).map((f) => [f.id, f.failures])).toEqual([['tests/e2e/a.spec.ts:5', 1]]);
  });

  it('the background run skips a commit that changed only docs since a passed full run (the owner, 2026-10-01)', () => {
    expect(onlyDocsChanged(['docs/progress.md', 'docs/adr/043-x.md', 'docs/spec/ui.md'])).toBe(true);
    expect(onlyDocsChanged(['docs/progress.md', 'scripts/x.ts'])).toBe(false);
    expect(onlyDocsChanged([])).toBe(false);
    const runs = [run({ commit: 'a' }), run({ commit: 'b', failedSteps: ['e2e'] }), run({ commit: 'c' }), run({ tier: 'fast', commit: 'd' })];
    expect(passedFullRuns(runs)).toEqual(['c', 'a']);
  });
});
