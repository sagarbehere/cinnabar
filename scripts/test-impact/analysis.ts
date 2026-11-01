// ADR 042: the checks the background run makes after a full run, and the report's numbers.
// Escapes (A): a test that failed in the full run although `verify:fast` didn't choose it.
// Flaky tests (C): a test that failed and passed on the same code.
import { ranInFastRun } from './phone';
import { docsOnly } from '../lib/paths';
import { daysBefore, median, REPORT_DAYS } from '../lib/stats';
import { BROWSER_STEPS } from './browsers';
import { RECORD_MAP_AT } from './paths';
import { testKey, type RunRecord, type TestResult } from './runlog';
import { groupBy } from '../../packages/core/src/group-by';

export interface EscapeCheck {
  /** No fast run tested this commit's code (committed without `verify:fast`, or edited after it). */
  noFastRun: boolean;
  /** Failed tests the fast run didn't choose. */
  escapes: TestResult[];
  /** Chosen tests that failed only in WebKit, which the fast tier doesn't run. */
  webkitOnly: TestResult[];
  /** [ADR 048] The snapshots failed, and the fast run didn't run them: a snapshot escape. */
  visual: boolean;
}

const fileOf = (id: string) => id.replace(/:\d+$/, '');

/**
 * [ADR 070] A test that "failed" in 0 ms never started (its browser didn't launch, 7ebef9a): a setup
 * fault, not a test's. Measured on the run log: every such failure is from that run, and no real one is.
 */
const neverStarted = (r: TestResult): boolean => r.status === 'failed' && r.duration === 0;

/** [ADR 070] What a report says about results left out as never started, or null when there were none. */
export function notStartedNote(results: readonly TestResult[]): string | null {
  const n = results.filter(neverStarted).length;
  if (!n) return null;
  return `not counted: ${n} test result${n === 1 ? '' : 's'} that failed before starting (a setup fault, ADR 070). If the browsers launched in that run, Playwright may be recording 0 ms for tests that ran: check before trusting the report.`;
}

export function checkEscapes(full: RunRecord, runs: readonly RunRecord[]): EscapeCheck {
  const fast = [...runs].reverse().find((r) => r.tier === 'fast' && r.tree === full.tree && r.at <= full.at);
  const failed = full.results.filter((r) => r.status === 'failed' && !neverStarted(r));
  if (!fast) return { noFastRun: true, escapes: [], webkitOnly: [], visual: false };
  const chose = (id: string) =>
    fast.mode === 'all' || !!fast.chosen?.tests.includes(id) || !!fast.chosen?.files.includes(fileOf(id));
  const ran = (r: TestResult) => ranInFastRun(r.project, fast.ranPhone === true, () => chose(r.id));
  const chromiumFailed = new Set(failed.filter((r) => r.project === 'chromium').map((r) => r.id));
  const escapes = failed.filter((r) => !ran(r) && (r.project === 'chromium' || !chromiumFailed.has(r.id)));
  const webkitOnly = failed.filter((r) => chose(r.id) && r.project === 'webkit' && !chromiumFailed.has(r.id)); // the phone project's run in verify:fast (ADR 174)
  // One entry per test, whichever browser it failed in.
  const unique = (xs: TestResult[]) => [...new Map(xs.map((x) => [x.id, x])).values()];
  // [ADR 121] A whole-suite choice leaves the snapshots to the full run on purpose: that is no escape.
  const visual = full.failedSteps.includes('visual') && fast.ranVisual === false && fast.mode !== 'all';
  return { noFastRun: false, escapes: unique(escapes), webkitOnly: unique(webkitOnly), visual };
}

export interface Flaky {
  id: string;
  title: string;
  project: string;
  failures: number;
  lastSeen: string;
}

/** Tests that failed and passed on the same code, within `days` before `now`. */
export function flakyTests(runs: readonly RunRecord[], now: Date, days = REPORT_DAYS): Flaky[] {
  const since = daysBefore(now, days);
  const seen = new Map<string, { passed: boolean; failures: number; lastFail: string; r: TestResult }>();
  for (const run of runs) {
    if (run.at < since) continue;
    for (const r of run.results) {
      if (r.status === 'skipped' || neverStarted(r)) continue;
      const key = `${run.tree}|${testKey(r)}`;
      const s = seen.get(key) ?? { passed: false, failures: 0, lastFail: '', r };
      if (r.status === 'passed') s.passed = true;
      else {
        if (r.status === 'flaky') s.passed = true; // failed and passed within one run (ADR 048, Q35)
        s.failures++;
        s.lastFail = run.at;
        s.r = r;
      }
      seen.set(key, s);
    }
  }
  const byTest = new Map<string, Flaky>();
  for (const s of seen.values()) {
    if (!s.passed || s.failures === 0) continue;
    const k = testKey(s.r);
    const f = byTest.get(k) ?? { id: s.r.id, title: s.r.title, project: s.r.project, failures: 0, lastSeen: '' };
    f.failures += s.failures;
    if (s.lastFail > f.lastSeen) f.lastSeen = s.lastFail;
    byTest.set(k, f);
  }
  return [...byTest.values()].sort((a, b) => b.failures - a.failures);
}

export interface Slower {
  id: string;
  title: string;
  project: string;
  /** Milliseconds, in this run and usually. */
  duration: number;
  usual: number;
}

/** A result whose duration is one attempt's: not skipped, not flaky (a flaky time is two attempts). */
const timed = (r: TestResult) => (r.status === 'passed' || r.status === 'failed') && !neverStarted(r); // ADR 070

/**
 * [ADR 045] Tests of a full run that took more than `factor` times their usual time and more than
 * `minMs` longer. Usual: the median over the test's last 10 runs (same browser) in earlier full runs
 * on the same machine, once there are 3.
 */
export function slowerTests(full: RunRecord, earlier: readonly RunRecord[], factor: number, minMs: number): Slower[] {
  const history = new Map<string, number[]>();
  for (const run of earlier) {
    if (run.tier !== 'full' || run.machine !== full.machine || run === full) continue;
    for (const r of run.results) {
      if (!timed(r)) continue;
      const k = testKey(r);
      const durations = history.get(k) ?? [];
      durations.push(r.duration);
      history.set(k, durations.slice(-10));
    }
  }
  const out: Slower[] = [];
  for (const r of full.results) {
    if (!timed(r)) continue;
    const past = history.get(testKey(r)) ?? [];
    if (past.length < 3) continue;
    const usual = median(past);
    if (r.duration > factor * usual && r.duration - usual > minMs) out.push({ id: r.id, title: r.title, project: r.project, duration: r.duration, usual });
  }
  return out.sort((a, b) => b.duration - b.usual - (a.duration - a.usual));
}

/**
 * The full runs that ran the end-to-end tests: not those of a docs-only commit (`mode: 'docs'`, ADR 048),
 * which run only the unit tests and record no end-to-end results. "The last full run" means the last of these.
 */
export const endToEndRuns = (runs: readonly RunRecord[]): RunRecord[] => runs.filter((r) => r.tier === 'full' && r.mode !== 'docs');

/** The slowest tests of a run. */
export const slowest = (run: RunRecord | undefined, n = 10): TestResult[] =>
  run ? [...run.results].filter((r) => r.status !== 'skipped').sort((a, b) => b.duration - a.duration).slice(0, n) : [];

/**
 * What the background full run does when everything changed since a commit whose full run passed is
 * documentation (ADR 042, amended by ADR 048, Q23): `skip`; with docs/spec among it, `unit` (the unit
 * tests and the spec and docs checks, since a unit test reads docs/spec). Otherwise `full`.
 */
export function fullRunPlan(paths: readonly string[]): 'skip' | 'unit' | 'full' {
  const docs = docsOnly(paths);
  return docs === 'spec' ? 'unit' : docs === 'docs' ? 'skip' : 'full';
}

/**
 * [ADR 048, R-101, R-168] What a change of only docs runs, in verify:fast and the full run alike: the docs and spec
 * checks; with docs/spec among them, the unit tests (a test reads the spec's examples, Q23) and the one structural
 * count a spec file can move (`arch:spec`).
 */
export const DOCS_CHECKS = ['docs:check', 'spec:check'];
export const SPEC_STEPS = ['test', 'arch:spec'];

/**
 * The full run's plan: its stages run one after another; a stage's lanes run side by side, and a lane's steps one
 * after another (the owner, 2026-10-31: the full run in parallel).
 */
export type Stages = string[][][];

/** Every step of a plan, in its order: stage by stage, lane by lane. */
export const stepsOf = (stages: Stages): string[] => stages.flat(2);

/** The npm scripts an `npm run a && npm test && …` script runs, `npm test` as `test`; any other form is refused. */
export function scriptSteps(script: string): string[] {
  return script.split(' && ').map((part) => {
    const step = /^npm run (\S+)$/.exec(part)?.[1] ?? (part === 'npm test' ? 'test' : null);
    if (step === null) throw new Error(`not a step the full run can run on its own: \`${part}\` in \`${script}\``);
    return step;
  });
}

/**
 * Steps that write files into the source folders while they run: the unit tests' import probes (`.cruise-probe*`,
 * `tests/integration/import-rules.test.ts`), which ESLint, dependency-cruiser and knip read. They never run beside
 * the checks (review F2 of 93f9fad), so they lead the second lane of the next stage.
 */
export const WRITES_PROBES: readonly string[] = ['test'];

/**
 * [ADR 048, ADR 051] The full run's plan (`quickChecks`: `verify:quick`'s steps, `scriptSteps` of its script), whether it
 * records coverage, and how its record is marked. A full plan: every quick check side by side, but `WRITES_PROBES`;
 * then the end-to-end tests, with those, Evolu's tests and then the snapshots beside them (measured, 2026-11-01: all
 * three at once pushed an Evolu test past its timeout); then the performance budgets, alone, last. A docs plan: its
 * checks side by side, then `WRITES_PROBES`. [ADR 161] A full plan records the map when it is at least `RECORD_MAP_AT`
 * commits old, or there is none to age (`mapAge` null: no map, or one off this branch).
 */
export function fullRunSteps(plan: 'unit' | 'full', mapAge: number | null, quickChecks: readonly string[]): { stages: Stages; recordCoverage: boolean; mode?: 'docs' } {
  const apart = (steps: readonly string[]) => [steps.filter((s) => !WRITES_PROBES.includes(s)), steps.filter((s) => WRITES_PROBES.includes(s))] as const;
  if (plan === 'unit') {
    const [checks, writers] = apart([...DOCS_CHECKS, ...SPEC_STEPS]);
    return { stages: [checks.map((s) => [s]), [writers]], recordCoverage: false, mode: 'docs' };
  }
  const [checks, writers] = apart(quickChecks);
  return {
    stages: [checks.map((s) => [s]), [['e2e'], [...writers, 'test:evolu', 'visual']], [['test:perf', 'perf:browser']]],
    recordCoverage: mapAge === null || mapAge >= RECORD_MAP_AT,
  };
}

/**
 * The full run's failed steps as logged and printed: `browsers` first when they didn't launch (ADR 067),
 * then each failed step, marked flaky when only retries failed it (ADR 048, Q35).
 */
export function fullRunFailures(r: { browsersFailed: boolean; failedSteps: readonly string[]; results: readonly TestResult[]; visualResults: readonly TestResult[] }): string[] {
  const resultsOf = (step: string) => (step === 'e2e' ? r.results : step === 'visual' ? r.visualResults : []);
  return [...(r.browsersFailed ? ['browsers'] : []), ...r.failedSteps.map((step) => stepName(step, resultsOf(step)))];
}

/** [ADR 067] The full run's steps when a browser didn't launch: those that need none, and a failed `browsers` step. */
export const withoutBrowserSteps = (stages: Stages): Stages =>
  stages.map((stage) => stage.map((lane) => lane.filter((s) => !BROWSER_STEPS.includes(s))).filter((lane) => lane.length)).filter((stage) => stage.length);

/**
 * [ADR 048, Q35] A failed step's name: `e2e (flaky)` (or `visual (flaky)`) when its tests failed only
 * because some needed their retry, so a flake is never mistaken for a failure or an escape.
 */
export function stepName(step: string, results: readonly TestResult[]): string {
  return !results.some((r) => r.status === 'failed') && results.some((r) => r.status === 'flaky') ? `${step} (flaky)` : step;
}

/** [ADR 054] Whether a run (fast or full) passed on exactly this tree: the commit gate. */
export const passedOn = (runs: readonly RunRecord[], tree: string): boolean =>
  runs.some((r) => r.tree === tree && r.failedSteps.length === 0);

/**
 * [ADR 122] The tree of this machine's newest passed verify:fast that chose from the same map's commit,
 * or null: what it tested needn't be chosen again while those files keep that content. Only a run that
 * ran its own choice counts (`some`, or `none` when nothing needed an end-to-end test): one that left
 * the whole suite to the full run (`all`, ADR 121), or ran the docs checks alone, tested no app code
 * (review F1 of 448b139).
 */
export function lastPassedTree(runs: readonly RunRecord[], machine: string, base: string): string | null {
  const passed = runs.filter((r) => r.tier === 'fast' && r.machine === machine && r.commit === base && r.failedSteps.length === 0 && (r.mode === 'some' || r.mode === 'none'));
  return passed.length ? (passed[passed.length - 1] as RunRecord).tree : null;
}

/** [ADR 042] How many of the newest passed full runs the plan looks back over for an ancestor. */
const PASSED_LOOKBACK = 20;

/**
 * [ADR 042, ADR 048 (Q23)] What the full run of `sha` runs, decided by its newest ancestor (of the last
 * `PASSED_LOOKBACK` passed runs): nothing when that is `sha` itself or only docs changed since; the unit
 * tests and the docs checks when docs/spec is among them; else everything (R-90: out of verify-commit.ts).
 */
export function fullRunPlanFor(sha: string, passed: readonly string[], git: { isAncestor: (a: string) => boolean; pathsSince: (a: string) => string[] }): { plan: 'skip' | 'unit' | 'full'; since: string | null } {
  for (const ancestor of passed.slice(0, PASSED_LOOKBACK)) {
    if (!git.isAncestor(ancestor)) continue;
    return { plan: ancestor === sha ? 'skip' : fullRunPlan(git.pathsSince(ancestor)), since: ancestor };
  }
  return { plan: 'full', since: null };
}

/** The commits whose full run passed, newest first. */
export const passedFullRuns = (runs: readonly RunRecord[]): string[] =>
  [...runs].reverse().filter((r) => r.tier === 'full' && r.failedSteps.length === 0).map((r) => r.commit);

export interface FastTrend {
  mode: string;
  runs: number;
  /** Median seconds over the whole period. */
  median: number;
  /** Median seconds over the last `RECENT_DAYS`; null with fewer than `MIN_RECENT_RUNS` runs there. */
  recent: number | null;
  /** The recent median is more than `SLOWER_TREND` times the period's: a regression worth a look. */
  slower: boolean;
}
/** [ADR 122] The window compared with the whole period, and the least runs that make its median mean something. */
const RECENT_DAYS = 7;
const MIN_RECENT_RUNS = 3;
export const SLOWER_TREND = 1.25;

/** [ADR 122] verify:fast's time per kind of choice, instead of one fixed budget: the period's median against the last week's. */
export function fastTrends(fast: readonly RunRecord[], now: Date): FastTrend[] {
  const since = daysBefore(now, RECENT_DAYS);
  const byMode = groupBy(fast, (r) => r.mode ?? '?');
  return [...byMode].sort(([a], [b]) => a.localeCompare(b)).map(([mode, rs]) => {
    const all = median(rs.map((r) => r.seconds));
    const late = rs.filter((r) => r.at >= since).map((r) => r.seconds);
    const recent = late.length >= MIN_RECENT_RUNS ? median(late) : null;
    return { mode, runs: rs.length, median: all, recent, slower: recent !== null && recent > all * SLOWER_TREND };
  });
}

/** [R-191] What a full run's end-to-end tests cost, from each test's own time: how many ran, their sum and median (s). */
export function e2eCost(run: RunRecord): { tests: number; summed: number; median: number } | null {
  // A test that never started reads 0 ms (ADR 070): it cost nothing and says nothing.
  const seconds = run.results.filter((r) => r.status !== 'skipped' && r.duration > 0).map((r) => r.duration / 1000);
  return seconds.length ? { tests: seconds.length, summed: seconds.reduce((a, b) => a + b, 0), median: median(seconds) } : null;
}

/** [R-191] The runs compared at each end of a period. */
export const PERIOD_ENDS = 5;
/**
 * [R-191] Each step's median seconds over the first and the last `PERIOD_ENDS` runs that timed it, in the order the steps last
 * ran; `overlap` when it has fewer than twice `PERIOD_ENDS` timed runs, so the two ends share some.
 */
export function stepTrends(runs: readonly RunRecord[]): { name: string; runs: number; first: number; last: number; overlap: boolean }[] {
  const byStep = groupBy(runs.flatMap((r) => r.steps ?? []), (s) => s.name, (s) => s.seconds);
  return [...byStep].map(([name, seconds]) => ({ name, runs: seconds.length, first: median(seconds.slice(0, PERIOD_ENDS)), last: median(seconds.slice(-PERIOD_ENDS)), overlap: seconds.length < 2 * PERIOD_ENDS }));
}

/** [ADR 042] A tier's runs over the period: how many, their median, the last `PERIOD_ENDS` runs' against the first `PERIOD_ENDS`, how many failed (s). */
export function tierSummary(rs: readonly RunRecord[]): { runs: number; median: number; recent: number; earliest: number; failed: number } {
  const seconds = rs.map((r) => r.seconds);
  return { runs: rs.length, median: median(seconds), recent: median(seconds.slice(-PERIOD_ENDS)), earliest: median(seconds.slice(0, PERIOD_ENDS)), failed: rs.filter((r) => r.failedSteps.length).length };
}

/** [ADR 042] How verify:fast chose: its runs per kind of choice, and the suite's average share (%) when it chose some. */
export function choiceShare(fast: readonly RunRecord[]): { modes: [string, number][]; share: number } {
  const modes = new Map<string, number>();
  for (const r of fast) modes.set(r.mode ?? '?', (modes.get(r.mode ?? '?') ?? 0) + 1);
  const some = fast.filter((r) => r.mode === 'some' && r.total);
  const share = some.length ? Math.round((100 * some.reduce((a, r) => a + (r.chosenCount ?? 0) / (r.total ?? 1), 0)) / some.length) : 0;
  return { modes: [...modes], share };
}

/** The tests a run holds, each in each browser once. */
export const testCount = (run: RunRecord): number => new Set(run.results.map(testKey)).size;

/**
 * [ADR 045] For each machine with an end-to-end full run in `recent`, its last one in `runs` and the runs logged before
 * it, which its SLOWER tests are measured against.
 */
export function lastFullPerMachine(recent: readonly RunRecord[], runs: readonly RunRecord[]): { machine: string; last: RunRecord; earlier: RunRecord[] }[] {
  return [...new Set(endToEndRuns(recent).map((r) => r.machine))].map((machine) => {
    const last = endToEndRuns(runs).reverse().find((r) => r.machine === machine) as RunRecord;
    return { machine, last, earlier: runs.slice(0, runs.indexOf(last)) };
  });
}
