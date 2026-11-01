/**
 * npm run verify:commit [-- <commit>]   run the full `npm run verify` on a commit (default HEAD)
 *
 * The full run of ADR 042's second tier, on both machines, in the background after each commit: it
 * runs in a separate checkout, so work continues in this one without the run testing half-finished
 * edits. The checkout (VERIFY_DIR, default ~/cinnabar-verify) is cloned once and reused;
 * dependencies are reinstalled only when package-lock.json changed. It uses its own ports (`FULL_RUN_PORTS`,
 * for the app and the stories), so `verify:fast` can run here meanwhile. Its rules are in
 * `scripts/test-impact/full-run.ts` (R-165); this file only wires them. Output goes to
 * <VERIFY_DIR>/verify-<sha>.log.
 *
 * It runs the steps of `npm run verify` in stages, some side by side (`fullRunSteps`: the quick checks, then the
 * end-to-end tests beside Evolu's and the snapshots, then the performance budgets alone), and names each that failed (ADR 048). It also records the coverage map for choosing tests
 * (TEST_IMPACT_RECORD), kept only when the end-to-end step passed, logs the run, and reports escapes
 * (failed tests or snapshots `verify:fast` didn't run), flaky tests and tests that got slower
 * (ADR 045: the full run has no total time budget).
 */
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { scopedReview } from './arch/periodic';
import { changedPaths, git, isAncestor } from './lib/git';
import { fullRunPlanFor, fullRunSteps, passedFullRuns, fullRunFailures, scriptSteps, slowerTests, stepsOf, withoutBrowserSteps } from './test-impact/analysis';
import { inWebKit } from './test-impact/phone';
import { browserNote, browsersFor, checkBrowsers } from './test-impact/browsers';
import { browserNeeds, fullRunEnv, fullRunReport, INSTALL_LOCKFILES, installNeeded, lockHash, mapDecision, runStages, type TimedStep } from './test-impact/full-run';
import { fullRunOutputs, RECORD_MAP_AT, SLOWER_FACTOR, SLOWER_MIN_MS } from './test-impact/paths';
import { discardMap, promoteMap } from './test-impact/record';
import { appendRun, readRuns, resultsFromFile, type RunRecord } from './test-impact/runlog';
import { faultNote, reportNames as faultReports, webkitFaultsBetween } from './test-impact/environment';
import { strayNote, strayTestProcesses } from './test-impact/strays';
import { acquireFullRunLock } from './test-impact/tier-lock';
import { keepTraces, pruneTraces, traceCost, tracesFromFile } from './test-impact/traces';
import { REPO_ROOT, VISUAL_DIR } from './lib/paths';
import { mapAge, readMap } from './test-impact/gather';

const here = REPO_ROOT;
const sha = git(['rev-parse', `${process.argv[2] ?? 'HEAD'}^{commit}`], { cwd: here });
const dir = process.env.VERIFY_DIR ?? join(homedir(), 'cinnabar-verify');

// ADR 042, ADR 048 (Q23): after a commit whose full run passed, a range of only docs runs nothing,
// and one with docs/spec in it runs the unit tests and the spec and docs checks.
const { plan, since } = fullRunPlanFor(sha, passedFullRuns(readRuns()), {
  isAncestor: (a) => isAncestor(a, sha, here),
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

const locks = lockHash(INSTALL_LOCKFILES.map((f) => readFileSync(join(dir, f))));
const stamp = join(dir, 'node_modules', '.verify-commit-lock-hash');
if (installNeeded(existsSync(stamp) ? readFileSync(stamp, 'utf8') : null, locks)) {
  execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' });
  writeFileSync(stamp, locks);
}

const outputs = fullRunOutputs(sha);
const log = join(dir, outputs.log);
console.log(`verify:commit: ${sha.slice(0, 7)} in ${dir}, log ${log}`);
const started = Date.now();
writeFileSync(log, '');
const json = join(dir, outputs.e2eJson);
rmSync(json, { force: true });
const visualJson = join(dir, outputs.visualJson);
rmSync(visualJson, { force: true });
// ADR 161: the map is recorded again once it is RECORD_MAP_AT commits old (recording costs Chromium about 40% of its time).
const recorded = readMap();
const age = recorded ? mapAge(here, recorded.commit, sha) : null;
const quickChecks = scriptSteps(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts['verify:quick']);
const run = fullRunSteps(plan === 'unit' ? 'unit' : 'full', age, quickChecks);
if (plan !== 'unit' && !run.recordCoverage) console.log(`verify:commit: the coverage map is ${age} commits old: kept, not recorded (again from ${RECORD_MAP_AT}, ADR 161)`);
// ADR 067: the checkout's own Playwright launches the browsers first; without them, only the steps that need none run.
const browserProblem = browserNote(checkBrowsers(here, dir, browsersFor('full', browserNeeds(stepsOf(run.stages)))), dir);
if (browserProblem) console.log(`verify:commit: ${browserProblem}`);
const stages = browserProblem ? withoutBrowserSteps(run.stages) : run.stages;
const env = { ...process.env, ...fullRunEnv({ steps: stepsOf(stages), recordCoverage: run.recordCoverage, e2eJson: json, visualJson }) };
// R-191: each step timed, so the run's growth can be told apart by step. Each step writes to its own file, added to
// the log when its stage ends, so steps side by side never interleave there.
const stepLog = (step: string) => `${log}.${step.replaceAll(':', '-')}`;
const runStep = (step: string): Promise<TimedStep> => new Promise((done) => {
  const at = Date.now();
  const file = stepLog(step);
  const fd = openSync(file, 'w');
  let finished = false; // a process that fails to start may report both 'error' and 'close'
  const finish = (ok: boolean, problem = '') => {
    if (finished) return;
    finished = true;
    closeSync(fd);
    if (problem) appendFileSync(file, `\nverify:commit: ${step} didn't start: ${problem}\n`);
    done({ name: step, seconds: Math.round((Date.now() - at) / 1000), ok });
  };
  spawn('npm', ['run', step], { cwd: dir, stdio: ['ignore', fd, fd], env }).on('error', (e) => finish(false, e.message)).on('close', (code) => finish(code === 0));
});
const timed = await runStages(stages, runStep, (stage) => {
  for (const s of stage) {
    appendFileSync(log, `\n===== ${s.name} (${s.seconds} s, ${s.ok ? 'passed' : 'failed'}) =====\n${readFileSync(stepLog(s.name), 'utf8')}`);
    rmSync(stepLog(s.name));
  }
});
const failedSteps = timed.filter((s) => !s.ok).map((s) => s.name);
const outcome = (name: string) => ({ passed: timed.some((s) => s.name === name && s.ok) });
const results = resultsFromFile(json, outcome('e2e'));
const visualResults = resultsFromFile(visualJson, outcome('visual'), VISUAL_DIR);
// ADR 048, Q35: a step that failed only because tests needed their retry is named so.
const stepNames = fullRunFailures({ browsersFailed: browserProblem !== null, failedSteps, results, visualResults });
const seconds = Math.round((Date.now() - started) / 1000);
const minutes = (seconds / 60).toFixed(1);
const passed = stepNames.length === 0;
console.log(`verify:commit: ${sha.slice(0, 7)} ${passed ? 'PASSED' : `FAILED (${stepNames.join(', ')})`} in ${minutes} min`);
const strayLine = strayNote(strays);
if (strayLine) console.log(`verify:commit: ${strayLine}`);
const map = mapDecision({ failedSteps, browsersFailed: browserProblem !== null, recordCoverage: run.recordCoverage });
if (map === 'discard') discardMap();
else if (map === 'promote') console.log(promoteMap() ? 'verify:commit: coverage map updated' : 'verify:commit: no new coverage map was recorded, so the old one stays (see the log)');

// ADR 042: log the run, then look for escapes (A), flaky tests (C) and, ADR 045, tests that got slower (E).
const record: RunRecord = {
  at: new Date().toISOString(), machine: hostname(), tier: 'full', tree: git(['rev-parse', `${sha}^{tree}`], { cwd: dir }), commit: sha,
  ...(run.mode ? { mode: run.mode } : {}), seconds, steps: timed.map(({ name, seconds: s }) => ({ name, seconds: s })), results, failedSteps: stepNames,
};
const runs = readRuns();
appendRun(record);
// ADR 067: without browsers no end-to-end test ran, so there is nothing to analyse (the note above says so).
if (!browserProblem) {
  for (const line of fullRunReport(record, visualResults, runs, new Date())) console.log(`verify:commit: ${line}`);
  const slower = slowerTests(record, runs, SLOWER_FACTOR, SLOWER_MIN_MS);
  for (const s of slower) {
    console.log(`verify:commit: SLOWER: ${s.id} (${s.project}) “${s.title}” took ${(s.duration / 1000).toFixed(1)} s, usually ${(s.usual / 1000).toFixed(1)} s.`);
  }
  // ADR 066: WebKit's own faults during the run slow whatever runs next; say so, so a SLOWER line isn't taken for a regression.
  const faults = faultNote(webkitFaultsBetween(faultReports(), started, Date.now()), slower.some((s) => inWebKit(s.project)));
  if (faults) console.log(`verify:commit: ${faults}`);
  // ADR 078: keep the SLOWER WebKit tests' traces (the rest go with the next run's results), and say what recording them cost.
  const traces = tracesFromFile(json);
  const keptDir = join(dir, outputs.traces);
  for (const k of keepTraces(traces, slower.filter((s) => inWebKit(s.project)), keptDir, sha)) {
    console.log(`verify:commit: trace of ${k.id} (${k.project}): ${k.path ?? 'none was recorded'}`);
  }
  pruneTraces(keptDir);
  const cost = traceCost(traces);
  if (cost.files) console.log(`verify:commit: WebKit traces: ${cost.files} recorded, ${(cost.bytes / 1e6).toFixed(0)} MB`);
}
const reviewDue = scopedReview(here).reminder;
if (reviewDue) console.log(`verify:commit: REVIEW DUE: ${reviewDue}`);
process.exit(passed ? 0 : 1);
