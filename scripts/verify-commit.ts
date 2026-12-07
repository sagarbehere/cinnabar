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
 * end-to-end tests beside Evolu's and the snapshots, then the performance budgets alone), and names each that failed (ADR 048). It logs
 * the run, which a deploy reads (ADR 205), and reports flaky tests and tests that got slower (ADR 045: the full run has
 * no total time budget). The end-to-end, phone and snapshot tests run only here (ADR 205).
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, hostname } from 'node:os';
import { join } from 'node:path';
import { scopedReview } from './arch/periodic';
import { changedPaths, fileAt, git, isAncestor } from './lib/git';
import {
  fullRunPlanFor,
  fullRunSteps,
  BUDGET_STEPS,
  passedFullRuns,
  fullRunFailures,
  scriptSteps,
  slowerTests,
  stepsOf,
  withoutBrowserSteps,
} from './test-impact/analysis';
import { skippedOn, thisMachine } from './lib/machine-reach';
import { inWebKit } from './test-impact/phone';
import { browserNote, browsersFor, checkBrowsers } from './test-impact/browsers';
import {
  browserNeeds,
  fullRunEnv,
  fullRunReport,
  INSTALL_LOCKFILES,
  installNeeded,
  lockHash,
  mergeStepLogs,
  runJudgedStep,
  runStages,
  haltSteps,
  onStopSignal,
  runStep,
  stopRunningSteps,
} from './test-impact/full-run';
import {
  freeFromMeminfo,
  freeFromMemoryPressure,
  largestProcesses,
  MEMORY_SAMPLE_MS,
  memoryLine,
  mustStop,
  startProblem,
} from './test-impact/memory';
import { judgedStepName, machineJudge, verdictNote } from './test-impact/load-judge';
import { fullRunOutputs, SLOWER_FACTOR, SLOWER_MIN_MS } from './test-impact/paths';
import { appendRun, readRuns, resultsFromFile, type RunRecord } from './test-impact/runlog';
import { faultNote, reportNames as faultReports, webkitFaultsBetween } from './test-impact/environment';
import { strayNote, strayTestProcesses } from './test-impact/strays';
import { acquireFullRunLock } from './test-impact/tier-lock';
import { keepTraces, pruneTraces, traceCost, tracesFromFile } from './test-impact/traces';
import { strictBaseIn, strictStoriesFor } from './test-impact/strict-snapshots';
import { REPO_ROOT, VISUAL_DIR } from './lib/paths';

const here = REPO_ROOT;
const sha = git(['rev-parse', `${process.argv[2] ?? 'HEAD'}^{commit}`], { cwd: here });
const dir = process.env.VERIFY_DIR ?? join(homedir(), 'cinnabar-verify');

// ADR 042, ADR 048 (Q23): after a commit whose full run passed, a range of only docs runs nothing,
// and one with docs/spec in it runs the unit tests and the spec and docs checks.
const { plan, since } = fullRunPlanFor(sha, passedFullRuns(readRuns()), {
  isAncestor: (a) => isAncestor(a, sha, here),
  pathsSince: (a) => changedPaths(a, sha, here).map((c) => c.path),
  fileAt: (rev, path) => fileAt(rev, path, here),
});
if (plan === 'skip') {
  console.log(
    `verify:commit: ${sha.slice(0, 7)}: nothing to run (${since === sha ? 'already passed' : `only docs or a version bump changed since ${since?.slice(0, 7)}, whose full run passed`})`,
  );
  process.exit(0);
}
if (plan === 'unit')
  console.log(
    `verify:commit: only docs changed since ${since?.slice(0, 7)}, docs/spec among them: the unit tests and the spec and docs checks`,
  );

// ADR 252: the machine's free memory and its largest processes, now.
const memoryNow = () => {
  const free =
    process.platform === 'darwin'
      ? freeFromMemoryPressure(execFileSync('memory_pressure', ['-Q'], { encoding: 'utf8' }))
      : freeFromMeminfo(readFileSync('/proc/meminfo', 'utf8'));
  if (free === null) throw new Error('verify:commit: the free memory could not be read (ADR 252)');
  return { free, largest: largestProcesses(execFileSync('ps', ['-axo', 'rss=,pid=,comm='], { encoding: 'utf8' })) };
};
// ADR 065: one full run at a time, and `verify:fast` waits while one runs.
await acquireFullRunLock(sha);
// ADR 252 decision 1: never started on a machine already short of memory, read once the lock is held (its wait can be long).
const atStart = memoryNow();
const tooLittle = startProblem(atStart.free, atStart.largest);
if (tooLittle) {
  console.log(`verify:commit: not started: ${tooLittle}. Run it again once the machine has room.`);
  process.exit(1);
}

// ADR 092: test processes of either checkout already running now, named beside the timing; never stopped.
const strays = strayTestProcesses(execFileSync('ps', ['-axo', 'pid=,etime=,command='], { encoding: 'utf8' }), [
  here,
  dir,
]);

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
const quickChecks = scriptSteps(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).scripts['verify:quick']);
const run = fullRunSteps(plan === 'unit' ? 'unit' : 'full', quickChecks);
// ADR 067: the checkout's own Playwright launches the browsers first; without them, only the steps that need none run.
const browserProblem = browserNote(checkBrowsers(here, dir, browsersFor(browserNeeds(stepsOf(run.stages)))), dir);
if (browserProblem) console.log(`verify:commit: ${browserProblem}`);
const stages = browserProblem ? withoutBrowserSteps(run.stages) : run.stages;
// ADR 103, D159: the stories rendering a component changed since the last passing run (or in this commit, with none)
// compared strictly; `visual -- --update` counts from the same base (`strictBase`), so it rewrites what fails here.
const strict = strictStoriesFor(
  changedPaths(strictBaseIn(here, sha), sha, here).map((c) => c.path),
  dir,
);
if (strict.length)
  console.log(
    `verify:commit: snapshots compared strictly (a component they render changed, ADR 103): ${strict.join(', ')}`,
  );
const env = { ...process.env, ...fullRunEnv({ steps: stepsOf(stages), e2eJson: json, visualJson, strict }) };
// R-191: each step timed, so the run's growth can be told apart by step. Each step writes to its own file, added to
// the log when its stage ends, so steps side by side never interleave there.
const stepLog = (step: string) => join(dir, outputs.stepLog(step));
// ADR 217: a performance budget missed under load runs again once the machine is quiet, never failing on the load.
const judge = machineJudge((load) =>
  console.log(
    `verify:commit: a budget failed at a load of ${load.toFixed(1)}; the machine is quiet now, so it runs again`,
  ),
);
// ADR 252 decisions 2–4: free memory recorded every 30 s; below the line, the run's own steps stopped; and stopped too
// when the full run itself is, so no browser or worker outlives it.
const memoryLog = join(dir, `memory-${sha.slice(0, 7)}.log`);
writeFileSync(memoryLog, `${memoryLine(new Date(), atStart.free, atStart.largest)}\n`);
console.log(`verify:commit: memory recorded in ${memoryLog}`);
let stoppedFor: string | null = null;
const watch = setInterval(() => {
  try {
    const now = memoryNow();
    const line = memoryLine(new Date(), now.free, now.largest);
    appendFileSync(memoryLog, `${line}\n`);
    if (stoppedFor === null && mustStop(now.free)) {
      stoppedFor = line;
      console.log(`verify:commit: STOPPED: free memory ran low (${line}); ${haltSteps()} step(s) stopped (ADR 252)`);
    }
  } catch (error) {
    // a sample that failed is reported and the next one tried: the run goes on, its watch with it
    console.log(`verify:commit: a memory sample failed (${error instanceof Error ? error.message : String(error)})`);
  }
}, MEMORY_SAMPLE_MS);
// ADR 252 decision 4: however the full run ends, its steps' process groups end with it: a signal stops them (and keeps
// any other from starting), then kills what is left; a second signal at once; any exit kills what is left.
process.on('exit', () => stopRunningSteps('SIGKILL'));
const stopSignal = onStopSignal(() => process.exit(1));
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stopSignal);
const timed = await runStages(
  stages,
  (step) =>
    BUDGET_STEPS.includes(step)
      ? runJudgedStep(step, { cwd: dir, env, file: stepLog(step) }, judge)
      : runStep(step, { cwd: dir, env, file: stepLog(step) }),
  (stage) => mergeStepLogs(log, stage, stepLog),
);
clearInterval(watch);
for (const s of timed) {
  const note = s.verdict && verdictNote(s.name, s.verdict, judge.busy);
  if (note) console.log(`verify:commit: ${note}`);
}
const failedSteps = timed.filter((s) => !s.ok).map((s) => (s.verdict ? judgedStepName(s.name, s.verdict) : s.name));
const outcome = (name: string) => ({ passed: timed.some((s) => s.name === name && s.ok) });
const results = resultsFromFile(json, outcome('e2e'));
const visualResults = resultsFromFile(visualJson, outcome('visual'), VISUAL_DIR);
// ADR 048, Q35: a step that failed only because tests needed their retry is named so.
const stepNames = [
  ...(stoppedFor ? ['memory'] : []),
  ...fullRunFailures({ browsersFailed: browserProblem !== null, failedSteps, results, visualResults }),
];
const seconds = Math.round((Date.now() - started) / 1000);
const minutes = (seconds / 60).toFixed(1);
const passed = stepNames.length === 0;
console.log(
  `verify:commit: ${sha.slice(0, 7)} ${passed ? 'PASSED' : `FAILED (${stepNames.join(', ')})`} in ${minutes} min`,
);
const strayLine = strayNote(strays);
if (strayLine) console.log(`verify:commit: ${strayLine}`);

const skipped = skippedOn(
  thisMachine(),
  timed.map((s) => s.name),
); // ADR 205's amendment
// ADR 042: log the run, then look for flaky tests (C) and, ADR 045, tests that got slower (E).
const record: RunRecord = {
  at: new Date().toISOString(),
  machine: hostname(),
  tier: 'full',
  tree: git(['rev-parse', `${sha}^{tree}`], { cwd: dir }),
  commit: sha,
  ...(run.mode ? { mode: run.mode } : {}),
  seconds,
  steps: timed.map(({ name, seconds: s }) => ({ name, seconds: s })),
  ...(skipped.length ? { skipped } : {}),
  results,
  failedSteps: stepNames,
};
const runs = readRuns();
appendRun(record);
// ADR 067: without browsers no end-to-end test ran, so there is nothing to analyse (the note above says so).
if (!browserProblem) {
  for (const line of fullRunReport(record, visualResults, runs, new Date())) console.log(`verify:commit: ${line}`);
  const slower = slowerTests(record, runs, SLOWER_FACTOR, SLOWER_MIN_MS);
  for (const s of slower) {
    console.log(
      `verify:commit: SLOWER: ${s.id} (${s.project}) “${s.title}” took ${(s.duration / 1000).toFixed(1)} s, usually ${(s.usual / 1000).toFixed(1)} s.`,
    );
  }
  // ADR 066: WebKit's own faults during the run slow whatever runs next; say so, so a SLOWER line isn't taken for a regression.
  const faults = faultNote(
    webkitFaultsBetween(faultReports(), started, Date.now()),
    slower.some((s) => inWebKit(s.project)),
  );
  if (faults) console.log(`verify:commit: ${faults}`);
  // ADR 078: keep the SLOWER WebKit tests' traces (the rest go with the next run's results), and say what recording them cost.
  const traces = tracesFromFile(json);
  const keptDir = join(dir, outputs.traces);
  for (const k of keepTraces(
    traces,
    slower.filter((s) => inWebKit(s.project)),
    keptDir,
    sha,
  )) {
    console.log(`verify:commit: trace of ${k.id} (${k.project}): ${k.path ?? 'none was recorded'}`);
  }
  pruneTraces(keptDir);
  const cost = traceCost(traces);
  if (cost.files)
    console.log(`verify:commit: WebKit traces: ${cost.files} recorded, ${(cost.bytes / 1e6).toFixed(0)} MB`);
}
const reviewDue = scopedReview(here).reminder;
if (reviewDue) console.log(`verify:commit: REVIEW DUE: ${reviewDue}`);
process.exit(passed ? 0 : 1);
