// ADR 042, mechanism B: one JSON line per run of either tier, read by `npm run test:report` and by
// the background run's checks for escapes (A) and flaky tests (C).
import { existsSync, readFileSync } from 'node:fs';
import { isAbsolute, relative } from 'node:path';
import { runsLog } from './paths';
import { appendJsonLine, readJsonLines } from '../lib/jsonl';
import { E2E_DIR, REPO_ROOT as repoRoot } from '../lib/paths';

export interface TestResult {
  /** `tests/e2e/x.spec.ts:12`. */
  id: string;
  title: string;
  project: string;
  /** `flaky`: failed, then passed on its retry; the run still fails (ADR 048, Q35). */
  status: 'passed' | 'failed' | 'flaky' | 'skipped';
  /** Milliseconds. */
  duration: number;
}

export interface RunRecord {
  at: string;
  machine: string;
  tier: 'fast' | 'full';
  /** The git tree tested: a commit with this tree is the same code (the commit gate matches on it). */
  tree: string;
  /** The commit tested (full runs) or HEAD (fast runs; before ADR 205, the coverage map's commit). */
  commit: string;
  /** Fast runs: `code` or `docs` (ADR 205; before it, the chooser's `none`, `some`, `all`); full runs: `docs` for a docs plan. */
  mode?: 'docs' | 'code' | 'none' | 'some' | 'all';
  /** Fast runs before ADR 205: what the chooser chose. */
  chosen?: { tests: string[]; files: string[] };
  chosenCount?: number;
  total?: number;
  seconds: number;
  /** Full runs since R-191: each step's wall time, in the order run, so the run's growth can be told apart by step. */
  steps?: { name: string; seconds: number }[];
  /** Older runs only: the budget they were held to (ADR 122 removed it). */
  budget?: number;
  /** End-to-end results (failed ones always; all of them for full runs, for flaky checks). */
  results: TestResult[];
  /** ADR 205's amendment: each step that skipped tests this machine can't run, with what (`skippedOn`); none or absent: nothing. */
  skipped?: string[];
  /** Steps that failed, by name (`lint`, `test`, `e2e`, `visual`; `verify:quick` in runs before the stages). */
  failedSteps: string[];
  /** Fast runs before ADR 205: whether the snapshots ran.  */
  ranVisual?: boolean;
  /** Fast runs before ADR 205: whether it ran the phone project's tests (ADR 174). */
  ranPhone?: boolean;
  reasons?: string[];
}

export const appendRun = (r: RunRecord): void => appendJsonLine(runsLog(), r);

/** The run log; a line that doesn't parse is named and skipped (R-92: it feeds the commit gate, escapes and the full run's plan). */
export const readRuns = (): RunRecord[] => readJsonLines<RunRecord>(runsLog());

interface PwTest {
  projectName: string;
  status?: string;
  results: { status: string; duration: number; attachments?: { name: string; path?: string }[] }[];
}
interface PwSpec {
  title: string;
  file: string;
  line: number;
  tests: PwTest[];
}
interface PwSuite {
  title: string;
  specs?: PwSpec[];
  suites?: PwSuite[];
}

/** Visits every test of a Playwright JSON report with its spec and its describe titles: the one walker of a report. */
export function walkReport(json: string, visit: (spec: PwSpec, test: PwTest, describes: string[]) => void): void {
  const walk = (s: PwSuite, path: string[]) => {
    for (const spec of s.specs ?? []) for (const t of spec.tests) visit(spec, t, path);
    for (const child of s.suites ?? [])
      walk(child, child.title && !child.title.endsWith('.ts') ? [...path, child.title] : path);
  };
  for (const s of (JSON.parse(json) as { suites?: PwSuite[] }).suites ?? []) walk(s, []);
}

/**
 * A test's id, `tests/e2e/x.spec.ts:12`: what Playwright accepts to run just that test. The same
 * from the recorder (an absolute path) and from a report (a path relative to its test folder).
 */
export function testId(file: string, line: number, testDir = E2E_DIR): string {
  const path = isAbsolute(file) ? relative(repoRoot, file) : file.startsWith('tests/') ? file : `${testDir}/${file}`;
  return `${path}:${line}`;
}

/** R-166: one test in one browser, the key every map and set of results is read by. */
export const testKey = (r: { project: string; id: string }): string => `${r.project}|${r.id}`;

/** A report of a run in which no test ran: what a skipped step writes, so its pass reads as one (review F1 of 17f4bcd). */
export const EMPTY_REPORT = JSON.stringify({ suites: [] });

/**
 * R-166: the results in the report at `path`. None when no report was written: its step didn't run, or failed before
 * any test did. A step that passed without writing its report throws: its reporter isn't set up, and an empty list
 * would read as a run with no failures.
 */
export function resultsFromFile(path: string, step: { passed: boolean }, testDir = E2E_DIR): TestResult[] {
  if (existsSync(path)) return resultsFromReport(readFileSync(path, 'utf8'), testDir);
  if (step.passed) throw new Error(`the step passed but wrote no report at ${path}`);
  return [];
}

/**
 * The tests in a Playwright JSON report. Its outcome decides the status (`expected`, `unexpected`,
 * `flaky`, `skipped`), so a test meant to fail (`test.fail()`) passes when it fails and fails when it
 * passes; a report without one falls back to the last attempt. A retried pass is `flaky`.
 */
export function resultsFromReport(json: string, testDir = E2E_DIR): TestResult[] {
  const out: TestResult[] = [];
  walkReport(json, (spec, t, path) => {
    const last = t.results[t.results.length - 1];
    const byAttempt = !last
      ? 'skipped'
      : last.status === 'passed'
        ? 'passed'
        : last.status === 'skipped'
          ? 'skipped'
          : 'failed';
    const status =
      t.status === 'flaky'
        ? 'flaky'
        : t.status === 'skipped'
          ? 'skipped'
          : t.status === 'expected'
            ? byAttempt === 'skipped'
              ? 'skipped'
              : 'passed'
            : t.status === 'unexpected'
              ? 'failed'
              : byAttempt;
    out.push({
      id: testId(spec.file, spec.line, testDir),
      title: [...path, spec.title].join(' › '),
      project: t.projectName,
      status,
      duration: t.results.reduce((a, r) => a + r.duration, 0),
    });
  });
  return out;
}
