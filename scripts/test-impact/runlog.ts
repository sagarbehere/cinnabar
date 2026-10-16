// ADR 042, mechanism B: one JSON line per run of either tier, read by `npm run test:report` and by
// the background run's checks for escapes (A) and flaky tests (C).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { runsLog } from './paths';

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
  /** The git tree tested: a commit with this tree is the same code (escapes match on it). */
  tree: string;
  /** The commit (full runs) or the map's commit the choice was made against (fast runs). */
  commit: string;
  mode?: 'docs' | 'none' | 'some' | 'all';
  /** Fast runs: what was chosen. */
  chosen?: { tests: string[]; files: string[] };
  chosenCount?: number;
  total?: number;
  seconds: number;
  /** Older runs only: the budget they were held to (ADR 122 removed it). */
  budget?: number;
  /** End-to-end results (failed ones always; all of them for full runs, for flaky checks). */
  results: TestResult[];
  /** Steps that failed, by name (`verify:quick`, `e2e`, `visual`). */
  failedSteps: string[];
  /** Fast runs: whether the snapshots ran (ADR 048: a snapshot failure they skipped is an escape). */
  ranVisual?: boolean;
  reasons?: string[];
}

export function appendRun(r: RunRecord): void {
  mkdirSync(dirname(runsLog()), { recursive: true });
  appendFileSync(runsLog(), `${JSON.stringify(r)}\n`);
}

export function readRuns(): RunRecord[] {
  if (!existsSync(runsLog())) return [];
  return readFileSync(runsLog(), 'utf8').split('\n').filter(Boolean).flatMap((l) => {
    try {
      return [JSON.parse(l) as RunRecord];
    } catch {
      return [];
    }
  });
}

interface PwTest { projectName: string; status?: string; results: { status: string; duration: number; attachments?: { name: string; path?: string }[] }[] }
interface PwSpec { title: string; file: string; line: number; tests: PwTest[] }
interface PwSuite { title: string; specs?: PwSpec[]; suites?: PwSuite[] }

/** Visits every test of a Playwright JSON report with its spec and its describe titles: the one walker of a report. */
export function walkReport(json: string, visit: (spec: PwSpec, test: PwTest, describes: string[]) => void): void {
  const walk = (s: PwSuite, path: string[]) => {
    for (const spec of s.specs ?? []) for (const t of spec.tests) visit(spec, t, path);
    for (const child of s.suites ?? []) walk(child, child.title && !child.title.endsWith('.ts') ? [...path, child.title] : path);
  };
  for (const s of (JSON.parse(json) as { suites?: PwSuite[] }).suites ?? []) walk(s, []);
}

const repoRoot = resolve(import.meta.dirname, '../..');

/**
 * A test's id, `tests/e2e/x.spec.ts:12`: what Playwright accepts to run just that test. The same
 * from the recorder (an absolute path) and from a report (a path relative to its test folder).
 */
export function testId(file: string, line: number, testDir = 'tests/e2e'): string {
  const path = isAbsolute(file) ? relative(repoRoot, file) : file.startsWith('tests/') ? file : `${testDir}/${file}`;
  return `${path}:${line}`;
}

/**
 * The tests in a Playwright JSON report. Its outcome decides the status (`expected`, `unexpected`,
 * `flaky`, `skipped`), so a test meant to fail (`test.fail()`) passes when it fails and fails when it
 * passes; a report without one falls back to the last attempt. A retried pass is `flaky`.
 */
export function resultsFromReport(json: string, testDir = 'tests/e2e'): TestResult[] {
  const out: TestResult[] = [];
  walkReport(json, (spec, t, path) => {
    const last = t.results[t.results.length - 1];
    const byAttempt = !last ? 'skipped' : last.status === 'passed' ? 'passed' : last.status === 'skipped' ? 'skipped' : 'failed';
    const status = t.status === 'flaky' ? 'flaky' : t.status === 'skipped' ? 'skipped' : t.status === 'expected' ? (byAttempt === 'skipped' ? 'skipped' : 'passed') : t.status === 'unexpected' ? 'failed' : byAttempt;
    out.push({ id: testId(spec.file, spec.line, testDir), title: [...path, spec.title].join(' › '), project: t.projectName, status, duration: t.results.reduce((a, r) => a + r.duration, 0) });
  });
  return out;
}
