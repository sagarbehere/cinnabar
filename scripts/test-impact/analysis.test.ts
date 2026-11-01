import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkEscapes, choiceShare, e2eCost, lastFullPerMachine, testCount, tierSummary, fastTrends, stepTrends, fullRunPlanFor, lastPassedTree, endToEndRuns, flakyTests, fullRunPlan, fullRunSteps, scriptSteps, stepsOf, WRITES_PROBES, notStartedNote, passedFullRuns, passedOn, fullRunFailures, slowerTests, stepName, withoutBrowserSteps } from './analysis';
import type { RunRecord, TestResult } from './runlog';
import { join } from 'node:path';
import { REPO_ROOT } from '../lib/paths';

const res = (id: string, status: TestResult['status'], project = 'chromium'): TestResult => ({ id, title: id, project, status, duration: 1000 });
const run = (r: Partial<RunRecord>): RunRecord =>
  ({ at: '2026-10-01T10:00:00Z', machine: 'mac', tier: 'full', tree: 't1', commit: 'c1', seconds: 60, results: [], failedSteps: [], ...r });

describe('escapes and flaky tests (ADR 042, A and C)', () => {
  const fast = run({ tier: 'fast', at: '2026-10-01T09:00:00Z', mode: 'some', chosen: { tests: ['tests/e2e/a.spec.ts:5'], files: ['tests/e2e/b.spec.ts'] } });

  it('a failed test the fast run didn’t choose is an escape; chosen ones failing only in WebKit are reported apart', () => {
    const full = run({ results: [res('tests/e2e/a.spec.ts:5', 'failed', 'webkit'), res('tests/e2e/b.spec.ts:9', 'failed'), res('tests/e2e/c.spec.ts:3', 'failed'), res('tests/e2e/c.spec.ts:3', 'failed', 'webkit')] });
    const e = checkEscapes(full, [fast]);
    expect(e.noFastRun).toBe(false);
    expect(e.escapes.map((x) => x.id)).toEqual(['tests/e2e/c.spec.ts:3']);
    expect(e.webkitOnly.map((x) => x.id)).toEqual(['tests/e2e/a.spec.ts:5']);
  });

  it('ADR 174: a phone test failing ran in a fast run that ran the phone project, so it is neither an escape nor WebKit only; with no phone run it is an escape', () => {
    const full = run({ results: [res('tests/e2e/d.spec.ts:4', 'failed', 'phone')] });
    const ranPhone = checkEscapes(full, [{ ...fast, ranPhone: true }]);
    expect(ranPhone.escapes).toEqual([]);
    expect(ranPhone.webkitOnly).toEqual([]);
    expect(checkEscapes(full, [fast]).escapes.map((x) => x.id)).toEqual(['tests/e2e/d.spec.ts:4']);
  });

  it('a test that failed in 0 ms never started: not an escape, and not flaky (ADR 070)', () => {
    const notRun = { ...res('tests/e2e/c.spec.ts:3', 'failed'), duration: 0 };
    expect(checkEscapes(run({ results: [notRun] }), [fast]).escapes).toEqual([]);
    const later = run({ at: '2026-10-01T11:00:00Z', results: [res('tests/e2e/c.spec.ts:3', 'passed')] });
    expect(flakyTests([run({ results: [notRun] }), later], new Date('2026-10-02T00:00:00Z'))).toEqual([]);
    expect(flakyTests([run({ results: [res('tests/e2e/c.spec.ts:3', 'failed')] }), later], new Date('2026-10-02T00:00:00Z'))).toHaveLength(1); // a real failure still counts
    // Nor does it lower a test's usual time (ADR 070 review F1).
    const usual = [1, 2, 3].map((i) => run({ at: `2026-10-0${i}T10:00:00Z`, results: [{ ...res('t', 'passed'), duration: 1000 }] }));
    const zeros = [4, 5, 6].map((i) => run({ at: `2026-10-0${i}T10:00:00Z`, results: [{ ...res('t', 'failed'), duration: 0 }] }));
    expect(slowerTests(run({ at: '2026-10-07T10:00:00Z', results: [{ ...res('t', 'passed'), duration: 2500 }] }), [...usual, ...zeros], 3, 1000)).toEqual([]);
    // Each report says what it left out.
    expect(notStartedNote([res('x', 'passed')])).toBeNull();
    expect(notStartedNote([notRun, notRun])).toMatch(/^not counted: 2 test results that failed before starting/);
  });

  it('a snapshot failure on code whose fast run skipped the snapshots is a snapshot escape (ADR 048)', () => {
    const full = run({ failedSteps: ['visual'] });
    expect(checkEscapes(full, [{ ...fast, ranVisual: false }]).visual).toBe(true);
    expect(checkEscapes(full, [{ ...fast, ranVisual: true }]).visual).toBe(false);
    expect(checkEscapes(run({ failedSteps: ['e2e'] }), [{ ...fast, ranVisual: false }]).visual).toBe(false);
    // ADR 121: a whole-suite choice leaves the end-to-end tests and the snapshots to the full run, so their failures there aren't escapes.
    const whole = { ...fast, mode: 'all' as const, chosen: { tests: [], files: [] }, ranVisual: false };
    expect(checkEscapes(full, [whole]).visual).toBe(false);
    expect(checkEscapes(run({ results: [res('tests/e2e/c.spec.ts:3', 'failed')] }), [whole]).escapes).toEqual([]);
  });

  it('a fast run that ran everything has no escapes; a commit nobody fast-ran is noted', () => {
    const full = run({ results: [res('tests/e2e/c.spec.ts:3', 'failed')] });
    expect(checkEscapes(full, [{ ...fast, mode: 'all' }]).escapes).toEqual([]);
    expect(checkEscapes(full, [{ ...fast, tree: 'other' }]).noFastRun).toBe(true);
  });

  it('a flaky result (failed, then passed on its retry) is never an escape, and counts as flaky at once (ADR 048, Q35)', () => {
    const full = run({ results: [res('tests/e2e/c.spec.ts:3', 'flaky')] });
    expect(checkEscapes(full, [fast]).escapes).toEqual([]);
    expect(flakyTests([full], new Date('2026-10-02T00:00:00Z')).map((f) => [f.id, f.failures])).toEqual([['tests/e2e/c.spec.ts:3', 1]]);
  });

  it('a step that failed only because tests needed their retry is named flaky; a real failure is not (ADR 048, Q35)', () => {
    expect(stepName('e2e', [res('a', 'passed'), res('b', 'flaky')])).toBe('e2e (flaky)');
    expect(stepName('e2e', [res('a', 'failed'), res('b', 'flaky')])).toBe('e2e');
    expect(stepName('visual', [res('s', 'flaky')])).toBe('visual (flaky)');
    expect(stepName('verify:quick', [])).toBe('verify:quick');
    // A flaky snapshot run is no snapshot escape: that needs the plain `visual` step.
    expect(checkEscapes(run({ failedSteps: ['visual (flaky)'] }), [{ ...fast, ranVisual: false }]).visual).toBe(false);
  });

  const QUICK = ['typecheck', 'lint', 'test'];

  it('the full run in stages (the owner, 2026-10-31): the quick checks side by side; the end-to-end tests beside Evolu’s and then the snapshots; the performance budgets alone, last (ADR 051); for docs/spec only the unit tests and checks, recorded as docs (ADR 048, Q23)', () => {
    expect(fullRunSteps('full', null, QUICK)).toEqual({
      stages: [[['typecheck'], ['lint']], [['e2e'], ['test', 'test:evolu', 'visual']], [['test:perf', 'perf:browser']]],
      recordCoverage: true,
    });
    expect(fullRunSteps('unit', null, QUICK)).toEqual({ stages: [[['docs:check'], ['spec:check'], ['arch:spec']], [['test']]], recordCoverage: false, mode: 'docs' }); // R-101
  });

  it('the unit tests, which write import probes into the source folders, never run beside a check that reads them (review F2 of 93f9fad)', () => {
    for (const plan of ['full', 'unit'] as const) {
      for (const stage of fullRunSteps(plan, null, ['lint', 'lint:deps', 'arch:check', 'test', 'docs:check']).stages) {
        const steps = stage.flat();
        if (steps.some((s) => WRITES_PROBES.includes(s))) expect(steps.filter((s) => ['lint', 'lint:deps', 'arch:check', 'arch:spec'].includes(s)), plan).toEqual([]);
      }
    }
  });

  it('a script’s steps: each `npm run x` and `npm test`; any other form is refused, so the full run never drops part of a script', () => {
    expect(scriptSteps('npm run gen:check && npm test && npm run docs:check')).toEqual(['gen:check', 'test', 'docs:check']);
    expect(() => scriptSteps('npm run lint && tsx scripts/x.ts')).toThrow(/tsx scripts\/x.ts/);
    expect(() => scriptSteps('npm run lint -- --fix')).toThrow(/--fix/);
  });

  it('[ADR 161] the full run records the coverage map once it is 10 commits old (half MAX_MAP_AGE), or when there is none to age', () => {
    expect([0, 9, 10, 25].map((age) => fullRunSteps('full', age, QUICK).recordCoverage)).toEqual([false, false, true, true]);
    expect(fullRunSteps('full', null, QUICK).recordCoverage).toBe(true); // no map, or one off this branch
    expect(fullRunSteps('unit', 15, QUICK).recordCoverage).toBe(false);
  });

  it('without browsers, the full run keeps every step that needs none, and drops a lane or stage left empty (ADR 067)', () => {
    expect(withoutBrowserSteps(fullRunSteps('full', null, QUICK).stages)).toEqual([[['typecheck'], ['lint']], [['test', 'test:evolu']], [['test:perf']]]);
    expect(withoutBrowserSteps([[['e2e']], [['test']]])).toEqual([[['test']]]);
    expect(withoutBrowserSteps(fullRunSteps('unit', null, QUICK).stages)).toEqual(fullRunSteps('unit', null, QUICK).stages);
  });

  it('the full run’s failures: `browsers` first when they didn’t launch, then each step, flaky ones named so (ADR 067, ADR 048)', () => {
    const none = { results: [], visualResults: [] };
    expect(fullRunFailures({ browsersFailed: false, failedSteps: [], ...none })).toEqual([]);
    expect(fullRunFailures({ browsersFailed: true, failedSteps: [], ...none })).toEqual(['browsers']);
    expect(fullRunFailures({ browsersFailed: true, failedSteps: ['test:evolu'], ...none })).toEqual(['browsers', 'test:evolu']);
    expect(fullRunFailures({ browsersFailed: false, failedSteps: ['e2e', 'visual'], results: [res('a', 'flaky')], visualResults: [res('v', 'failed')] })).toEqual(['e2e (flaky)', 'visual']);
  });

  it('the commit gate: a passed run, fast or full, on exactly this tree (ADR 054)', () => {
    expect(passedOn([run({ tier: 'fast', tree: 't1' })], 't1')).toBe(true);
    expect(passedOn([run({ tier: 'full', tree: 't1' })], 't1')).toBe(true);
    expect(passedOn([run({ tier: 'fast', tree: 't1', failedSteps: ['e2e'] })], 't1')).toBe(false); // failed
    expect(passedOn([run({ tier: 'fast', tree: 't1', failedSteps: ['e2e (flaky)'] })], 't1')).toBe(false); // a flaky run isn't a pass
    expect(passedOn([run({ tier: 'fast', tree: 't2' })], 't1')).toBe(false); // other code
    expect(passedOn([run({ tier: 'fast', tree: 't1', failedSteps: ['e2e'] }), run({ tier: 'fast', tree: 't1' })], 't1')).toBe(true); // fixed and run again
    expect(passedOn([], 't1')).toBe(false); // no run log yet
  });

  it('`npm run verify` runs the same steps as the full run, one after another, the performance budgets last (ADR 051)', () => {
    const scripts: Record<string, string> = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')).scripts;
    const quick = scriptSteps(scripts['verify:quick'] as string);
    const verify = scriptSteps(scripts.verify as string).flatMap((s) => (s === 'verify:quick' ? quick : [s]));
    const full = stepsOf(fullRunSteps('full', null, quick).stages);
    expect([...verify].sort()).toEqual([...full].sort());
    expect(verify.slice(-2)).toEqual(full.slice(-2));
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

  it('after a passed full run, only docs since: skip; docs/spec among them: the unit tests (ADR 048, Q23)', () => {
    expect(fullRunPlan(['docs/progress.md', 'docs/adr/043-x.md'])).toBe('skip');
    expect(fullRunPlan(['docs/progress.md', 'docs/spec/ui.md'])).toBe('unit');
    expect(fullRunPlan(['docs/progress.md', 'scripts/x.ts'])).toBe('full');
    expect(fullRunPlan([])).toBe('full');
    const runs = [run({ commit: 'a' }), run({ commit: 'b', failedSteps: ['e2e'] }), run({ commit: 'c' }), run({ tier: 'fast', commit: 'd' })];
    expect(passedFullRuns(runs)).toEqual(['c', 'a']);
  });

  it('[ADR 045] a test is slower when it took over 3× its usual time and over 5 s longer, against its own machine\'s history', () => {
    const r = (ms: number, id = 'tests/e2e/a.spec.ts:5', project = 'webkit') => ({ ...res(id, 'passed', project), duration: ms });
    const past = [2000, 2100, 1900, 2050].map((ms) => run({ results: [r(ms), r(1000, 'tests/e2e/b.spec.ts:9')] }));
    const vps = run({ machine: 'vps', results: [r(60_000)] }); // another machine: not this one's history
    const now = run({ results: [r(30_000), r(4000, 'tests/e2e/b.spec.ts:9'), r(30_000, 'tests/e2e/new.spec.ts:1')] });
    // b: 4× but only 3 s longer; new: no history yet.
    expect(slowerTests(now, [...past, vps], 3, 5000).map((s) => [s.id, s.usual])).toEqual([['tests/e2e/a.spec.ts:5', 2000]]);
    expect(slowerTests(now, past.slice(0, 2), 3, 5000)).toEqual([]); // fewer than 3 earlier runs
    // A flaky result's time is two attempts: never compared, never history.
    const flakyNow = run({ results: [{ ...r(30_000), status: 'flaky' as const }] });
    expect(slowerTests(flakyNow, past, 3, 5000)).toEqual([]);
  });
});

describe('the last full run (the test report)', () => {
  it('is the last that ran the end-to-end tests: a docs-only full run (unit tests only, ADR 048) is not one', () => {
    const e2e = run({ commit: 'c1', results: [res('tests/e2e/a.spec.ts:5', 'passed')] });
    const docs = run({ commit: 'c2', mode: 'docs', at: '2026-10-01T11:00:00Z' });
    const fast = run({ commit: 'c3', tier: 'fast', at: '2026-10-01T12:00:00Z' });
    expect(endToEndRuns([e2e, docs, fast]).map((r) => r.commit)).toEqual(['c1']);
  });
});

describe('what a full run cost, by test and by step (R-191)', () => {
  it('the end-to-end figure is each test’s own time: summed and median, a test never started or skipped left out', () => {
    const timed = (duration: number, status: TestResult['status'] = 'passed'): TestResult => ({ id: `tests/e2e/a.spec.ts:${duration}`, title: 't', project: 'chromium', status, duration });
    expect(e2eCost(run({ seconds: 600, results: [timed(1000), timed(3000), timed(2000), timed(0, 'failed'), timed(9000, 'skipped')] }))).toEqual({ tests: 3, summed: 6, median: 2 });
    expect(e2eCost(run({ results: [] }))).toBeNull();
  });

  it('each step against itself: the median of the first five runs that timed it and of the last five; a run before steps were timed counts for none', () => {
    const steps = (e2e: number, visual?: number) => run({ steps: [{ name: 'e2e', seconds: e2e }, ...(visual === undefined ? [] : [{ name: 'visual', seconds: visual }])] });
    const runs = [run({}), ...[100, 110, 120, 130, 140].map((s) => steps(s)), ...[300, 310, 320, 330, 340].map((s) => steps(s, 20))];
    expect(stepTrends(runs)).toEqual([{ name: 'e2e', runs: 10, first: 120, last: 320, overlap: false }, { name: 'visual', runs: 5, first: 20, last: 20, overlap: true }]);
  });
});

describe('verify:fast’s time per kind of choice (ADR 122)', () => {
  const fast = (at: string, mode: NonNullable<RunRecord['mode']>, seconds: number): RunRecord => ({ at, machine: 'mac', tier: 'fast', tree: 't', commit: 'c', mode, seconds, results: [], failedSteps: [] });
  const now = new Date('2026-10-16T12:00:00Z');
  it('compares the last week’s median with the period’s, per kind, and says when it rose by more than a quarter', () => {
    const runs = [
      ...['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04'].map((d) => fast(`${d}T10:00:00Z`, 'none', 20)),
      ...['2026-10-14', '2026-10-15', '2026-10-16'].map((d) => fast(`${d}T10:00:00Z`, 'none', 125)),
      fast('2026-10-15T10:00:00Z', 'some', 60), fast('2026-10-16T10:00:00Z', 'some', 70),
    ];
    expect(fastTrends(runs, now)).toEqual([
      { mode: 'none', runs: 7, median: 20, recent: 125, slower: true },
      { mode: 'some', runs: 2, median: 60, recent: null, slower: false }, // too few recent runs to say
    ]);
  });
});

describe('the last pass verify:fast can build on (ADR 122)', () => {
  it('is this machine’s newest passed fast run against the same map’s commit that ran its own choice', () => {
    const runs = [
      run({ tier: 'fast', tree: 'old', commit: 'm1', mode: 'some' }),
      run({ tier: 'fast', tree: 'mine', commit: 'm2', mode: 'some' }),
      run({ tier: 'fast', tree: 'failed', commit: 'm2', mode: 'some', failedSteps: ['e2e'] }),
      run({ tier: 'fast', tree: 'vps', commit: 'm2', mode: 'none', machine: 'vps' }),
      run({ tier: 'fast', tree: 'deferred', commit: 'm2', mode: 'all' }), // the whole suite left to the full run: tested no app code
      run({ tier: 'fast', tree: 'docs', commit: 'm2', mode: 'docs' }),
      run({ tier: 'full', tree: 'full', commit: 'm2' }),
    ];
    expect(lastPassedTree(runs, 'mac', 'm2')).toBe('mine');
    expect(lastPassedTree(runs, 'mac', 'm3')).toBeNull(); // a new map: nothing to build on
  });
});

describe('what a full run runs (ADR 042, ADR 048, R-90)', () => {
  const paths: Record<string, string[]> = { p1: ['docs/progress.md'], p2: ['docs/spec/ui.md'], p3: ['packages/core/src/tasks.ts'] };
  const git = (ancestors: string[]) => ({ isAncestor: (a: string) => ancestors.includes(a), pathsSince: (a: string) => paths[a] ?? [] });
  it('the newest passed ancestor decides: itself, only docs, docs/spec, or code since it', () => {
    expect(fullRunPlanFor('s', ['s'], git(['s']))).toEqual({ plan: 'skip', since: 's' });
    expect(fullRunPlanFor('s', ['x', 'p1'], git(['p1']))).toEqual({ plan: 'skip', since: 'p1' }); // x isn't an ancestor
    expect(fullRunPlanFor('s', ['p2'], git(['p2']))).toEqual({ plan: 'unit', since: 'p2' });
    expect(fullRunPlanFor('s', ['p3', 'p1'], git(['p3', 'p1']))).toEqual({ plan: 'full', since: 'p3' });
    expect(fullRunPlanFor('s', [], git([]))).toEqual({ plan: 'full', since: null });
  });
  it('looks back over the newest 20 passed runs only', () => {
    const passed = [...Array.from({ length: 20 }, (_, i) => `n${i}`), 'p1'];
    expect(fullRunPlanFor('s', passed, git(['p1']))).toEqual({ plan: 'full', since: null });
  });
});

describe('the report’s arithmetic (R-165: out of test-report.ts)', () => {
  it('a tier: its median, the last five runs’ against the first five, and how many failed', () => {
    const rs = [10, 20, 30, 40, 50, 60, 70].map((seconds, i) => run({ seconds, failedSteps: i === 3 ? ['e2e'] : [] }));
    expect(tierSummary(rs)).toEqual({ runs: 7, median: 40, recent: 50, earliest: 30, failed: 1 });
  });

  it('verify:fast’s choices by kind, and its average share of the suite when it chose some', () => {
    const fast = (mode: NonNullable<RunRecord['mode']>, chosenCount?: number) => run({ tier: 'fast', mode, ...(chosenCount === undefined ? {} : { chosenCount, total: 100 }) });
    expect(choiceShare([fast('all'), fast('some', 10), fast('some', 30), fast('docs')])).toEqual({ modes: [['all', 1], ['some', 2], ['docs', 1]], share: 20 });
    expect(choiceShare([fast('all')]).share).toBe(0);
  });

  it('a run’s tests count each test in each browser once', () => {
    expect(testCount(run({ results: [res('tests/e2e/a.spec.ts:1', 'passed'), res('tests/e2e/a.spec.ts:1', 'passed', 'webkit'), res('tests/e2e/a.spec.ts:1', 'failed')] }))).toBe(2);
  });

  it('[ADR 045] each machine’s last end-to-end full run, against the runs before it; a docs run is none', () => {
    const a1 = run({ machine: 'mac', at: '2026-10-01T10:00:00Z' });
    const v1 = run({ machine: 'vps', at: '2026-10-02T10:00:00Z' });
    const a2 = run({ machine: 'mac', at: '2026-10-03T10:00:00Z' });
    const docs = run({ machine: 'mac', at: '2026-10-04T10:00:00Z', mode: 'docs' });
    const runs = [a1, v1, a2, docs];
    expect(lastFullPerMachine(runs, runs).map((m) => [m.machine, m.last, m.earlier.length])).toEqual([['mac', a2, 2], ['vps', v1, 1]]);
    expect(lastFullPerMachine([v1], runs).map((m) => m.machine)).toEqual(['vps']);
  });
});
