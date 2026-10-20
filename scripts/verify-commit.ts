/**
 * npm run verify:commit [-- <commit>]   run the full `npm run verify` on a commit (default HEAD)
 *
 * The full run of ADR 042's second tier, on both machines, in the background after each commit: it
 * runs in a separate checkout, so work continues in this one without the run testing half-finished
 * edits. The checkout (VERIFY_DIR, default ~/cinnabar-verify) is cloned once and reused;
 * dependencies are reinstalled only when package-lock.json changed. It uses its own ports (1520 for
 * the app, 4667 for the stories), so `verify:fast` can run here meanwhile. Output goes to
 * <VERIFY_DIR>/verify-<sha>.log.
 *
 * It runs the steps of `npm run verify` one by one (checks and unit tests, end-to-end, snapshots) and
 * names each that failed (ADR 048). It also records the coverage map for choosing tests
 * (TEST_IMPACT_RECORD), kept only when the end-to-end step passed, logs the run, and reports escapes
 * (failed tests or snapshots `verify:fast` didn't run), flaky tests and tests that got slower
 * (ADR 045: the full run has no total time budget).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { periodicReview } from './arch/periodic';
import { changedPaths, git } from './lib/git';
import { REPORT_DAYS } from './lib/stats';
import { checkEscapes, flakyTests, fullRunPlanFor, fullRunSteps, notStartedNote, passedFullRuns, fullRunFailures, slowerTests, withoutBrowserSteps } from './test-impact/analysis';
import { BROWSER_STEPS, browserNote, browsersFor, checkBrowsers } from './test-impact/browsers';
import { fullRunOutputs, SLOWER_FACTOR, SLOWER_MIN_MS } from './test-impact/paths';
import { discardMap, promoteMap } from './test-impact/record';
import { appendRun, readRuns, resultsFromReport, type RunRecord } from './test-impact/runlog';
import { faultNote, reportNames as faultReports, webkitFaultsBetween } from './test-impact/environment';
import { strayNote, strayTestProcesses } from './test-impact/strays';
import { acquireFullRunLock } from './test-impact/tier-lock';
import { WEBKIT_TRACE_ENV } from './test-impact/trace-env';
import { keepTraces, pruneTraces, traceCost, tracesFromReport } from './test-impact/traces';

const here = git(['rev-parse', '--show-toplevel']);
const sha = git(['rev-parse', `${process.argv[2] ?? 'HEAD'}^{commit}`]);
const dir = process.env.VERIFY_DIR ?? join(homedir(), 'cinnabar-verify');

// ADR 042, ADR 048 (Q23): after a commit whose full run passed, a range of only docs runs nothing,
// and one with docs/spec in it runs the unit tests and the spec and docs checks.
const { plan, since } = fullRunPlanFor(sha, passedFullRuns(readRuns()), {
  isAncestor: (a) => git(['merge-base', '--is-ancestor', a, sha], { cwd: here, allowFail: true }) !== null,
  pathsSince: (a) => changedPaths(a, sha, here).map((c) => c.path),
});
if (plan === 'skip') {
  console.log(`verify:commit: ${sha.slice(0, 7)}: nothing to run (${since === sha ? 'already passed' : `only docs changed since ${since?.slice(0, 7)}, whose full run passed`})`);
  process.exit(0);
}
if (plan === 'unit') console.log(`verify:commit: only docs changed since ${since?.slice(0, 7)}, docs/spec among them: the unit tests and the spec and docs checks`);

// ADR 065: one full run at a time, and `verify:fast` waits while one runs.
await acquireFullRunLock(sha);
// ADR 092: test processes of either checkout already running now, named beside the timing; never stopped.
const strays = strayTestProcesses(execFileSync('ps', ['-axo', 'pid=,etime=,command='], { encoding: 'utf8' }), [here, dir]);

if (!existsSync(join(dir, '.git'))) git(['clone', '-q', here, dir]);
// Fetch from this checkout, so a commit that isn't pushed yet can be verified too.
git(['fetch', '-q', here, '+refs/heads/*:refs/remotes/source/*', 'HEAD'], { cwd: dir });
git(['checkout', '-q', '--detach', sha], { cwd: dir });

const lockHash = createHash('sha256').update(readFileSync(join(dir, 'package-lock.json'))).digest('hex');
const stamp = join(dir, 'node_modules', '.verify-commit-lock-hash');
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== lockHash) {
  execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' });
  writeFileSync(stamp, lockHash);
}

const outputs = fullRunOutputs(sha);
const log = join(dir, outputs.log);
console.log(`verify:commit: ${sha.slice(0, 7)} in ${dir}, log ${log}`);
const started = Date.now();
const out = openSync(log, 'w');
const json = join(dir, outputs.e2eJson);
rmSync(json, { force: true });
const visualJson = join(dir, outputs.visualJson);
rmSync(visualJson, { force: true });
const run = fullRunSteps(plan === 'unit' ? 'unit' : 'full');
// ADR 067: the checkout's own Playwright launches the browsers first; without them, only the steps that need none run.
const needs = (step: string) => run.steps.includes(step) && BROWSER_STEPS.includes(step);
const browserProblem = browserNote(checkBrowsers(here, dir, browsersFor('full', { e2e: needs('e2e'), visual: needs('visual') })), dir);
if (browserProblem) console.log(`verify:commit: ${browserProblem}`);
const steps = browserProblem ? withoutBrowserSteps(run.steps) : run.steps;
// ADR 078: a trace of every WebKit test, so a SLOWER one can be read afterwards. E2E_BUILT: the end-to-end tests run
// against the built app (`tests/e2e/support/server.ts`).
const env = { ...process.env, E2E_BUILT: '1', ...(run.recordCoverage ? { TEST_IMPACT_RECORD: '1' } : {}), ...(steps.includes('e2e') ? { [WEBKIT_TRACE_ENV]: '1' } : {}), E2E_PORT: '1520', VISUAL_PORT: '4667', E2E_JSON: json, VISUAL_JSON: visualJson };
// Each step runs even when an earlier one failed, so every result is known.
// R-191: each step timed, so the run's growth can be told apart by step.
const timed = steps.map((step) => {
  const at = Date.now();
  const ok = spawnSync('npm', ['run', step], { cwd: dir, stdio: ['ignore', out, out], env }).status === 0;
  return { name: step, seconds: Math.round((Date.now() - at) / 1000), ok };
});
const failedSteps = timed.filter((s) => !s.ok).map((s) => s.name);
const results = existsSync(json) ? resultsFromReport(readFileSync(json, 'utf8')) : [];
const visualResults = existsSync(visualJson) ? resultsFromReport(readFileSync(visualJson, 'utf8'), 'tests/visual') : [];
// ADR 048, Q35: a step that failed only because tests needed their retry is named so.
const stepNames = fullRunFailures({ browsersFailed: browserProblem !== null, failedSteps, results, visualResults });
const seconds = Math.round((Date.now() - started) / 1000);
const minutes = (seconds / 60).toFixed(1);
const passed = stepNames.length === 0;
console.log(`verify:commit: ${sha.slice(0, 7)} ${passed ? 'PASSED' : `FAILED (${stepNames.join(', ')})`} in ${minutes} min`);
const strayLine = strayNote(strays);
if (strayLine) console.log(`verify:commit: ${strayLine}`);
// ADR 048: a failed end-to-end step's coverage stops at the failure (or is a flaky run's), so the old map stays.
if (failedSteps.includes('e2e') || browserProblem) discardMap();
else if (run.recordCoverage) console.log(promoteMap() ? 'verify:commit: coverage map updated' : 'verify:commit: no new coverage map was recorded, so the old one stays (see the log)');

// ADR 042: log the run, then look for escapes (A), flaky tests (C) and, ADR 045, tests that got slower (E).
const record: RunRecord = {
  at: new Date().toISOString(), machine: hostname(), tier: 'full', tree: git(['rev-parse', `${sha}^{tree}`], { cwd: dir }), commit: sha,
  ...(run.mode ? { mode: run.mode } : {}), seconds, steps: timed.map(({ name, seconds: s }) => ({ name, seconds: s })), results, failedSteps: stepNames,
};
const runs = readRuns();
appendRun(record);
// ADR 067: without browsers no end-to-end test ran, so there is nothing to analyse (the note above says so).
if (!browserProblem) {
  const notStarted = notStartedNote(results);
  if (notStarted) console.log(`verify:commit: ${notStarted}`);
  const esc = checkEscapes(record, runs);
  if (esc.noFastRun) console.log('verify:commit: no `verify:fast` run tested this commit’s code');
  for (const e of esc.escapes) console.log(`verify:commit: ESCAPE: ${e.id} (${e.project}) “${e.title}” failed but verify:fast didn’t choose it. Fix the chooser (scripts/test-impact/choose.ts) and add a test for it.`);
  if (esc.visual) console.log('verify:commit: ESCAPE: the snapshots failed, but verify:fast didn’t run them. Fix storiesCanSee (scripts/lib/paths.ts) or the chooser, and add a test for it.');
  for (const e of esc.webkitOnly) console.log(`verify:commit: WebKit only: ${e.id} “${e.title}” failed in WebKit, which verify:fast doesn’t run.`);
  for (const r of [...results, ...visualResults].filter((x) => x.status === 'flaky')) console.log(`verify:commit: FLAKY: ${r.id} (${r.project}) “${r.title}” failed, then passed on its retry.`);
  const failedIds = new Set(results.filter((r) => r.status === 'failed').map((r) => `${r.project}|${r.id}`));
  for (const f of flakyTests([...runs, record], new Date())) {
    if (failedIds.has(`${f.project}|${f.id}`)) console.log(`verify:commit: FLAKY: ${f.id} (${f.project}) “${f.title}” has failed and passed on the same code (${f.failures}× in ${REPORT_DAYS} days).`);
  }
  const slower = slowerTests(record, runs, SLOWER_FACTOR, SLOWER_MIN_MS);
  for (const s of slower) {
    console.log(`verify:commit: SLOWER: ${s.id} (${s.project}) “${s.title}” took ${(s.duration / 1000).toFixed(1)} s, usually ${(s.usual / 1000).toFixed(1)} s.`);
  }
  // ADR 066: WebKit's own faults during the run slow whatever runs next; say so, so a SLOWER line isn't taken for a regression.
  const faults = faultNote(webkitFaultsBetween(faultReports(), started, Date.now()), slower.some((s) => s.project === 'webkit'));
  if (faults) console.log(`verify:commit: ${faults}`);
  // ADR 078: keep the SLOWER WebKit tests' traces (the rest go with the next run's results), and say what recording them cost.
  const traces = existsSync(json) ? tracesFromReport(readFileSync(json, 'utf8')) : new Map<string, string>();
  const keptDir = join(dir, outputs.traces);
  for (const k of keepTraces(traces, slower.filter((s) => s.project === 'webkit'), keptDir, sha)) {
    console.log(`verify:commit: trace of ${k.id} (${k.project}): ${k.path ?? 'none was recorded'}`);
  }
  pruneTraces(keptDir);
  const cost = traceCost(traces);
  if (cost.files) console.log(`verify:commit: WebKit traces: ${cost.files} recorded, ${(cost.bytes / 1e6).toFixed(0)} MB`);
}
const reviewDue = periodicReview(here, new Date().toISOString().slice(0, 10)).reminder;
if (reviewDue) console.log(`verify:commit: REVIEW DUE: ${reviewDue}`);
process.exit(passed ? 0 : 1);
