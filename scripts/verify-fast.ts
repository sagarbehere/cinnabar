/**
 * npm run verify:fast    the check before a commit (ADR 042)
 *
 * The checks and all unit tests (`verify:quick`), then the end-to-end tests the change can affect,
 * in Chromium, and every phone project test (ADR 174), unless that is the whole suite, which the full run runs (ADR 121); chosen from the coverage map that the background full run records
 * (`npm run verify:commit`); the visual snapshots when the change is one a story can see (ADR 048). Only docs changed: just
 * the docs and spec checks, plus the unit tests when docs/spec changed (ADR 048). It prints what it
 * chose and why, and logs the run (`npm run test:report`).
 */
import { spawnSync } from 'node:child_process';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { stepName } from './test-impact/analysis';
import { browserNote, browsersFor, checkBrowsers } from './test-impact/browsers';
import { choose, docsSteps, fastSteps } from './test-impact/choose';
import { gather } from './test-impact/gather';
import { STRICT_STORIES_ENV, strictStories } from './test-impact/strict-snapshots';
import { appendRun, resultsFromFile, type TestResult } from './test-impact/runlog';
import { waitForFullRun } from './test-impact/tier-lock';
import { REPO_ROOT as repo, VISUAL_DIR } from './lib/paths';
import { tempDir } from './lib/temp-dir';

await waitForFullRun('verify:fast'); // ADR 065: never beside a full run on this machine
const started = Date.now();
const input = gather(repo);
const choice = choose(input);

const steps = fastSteps(choice);

const mapNote = input.map ? `map ${input.map.commit.slice(0, 7)}, ${input.mapAge ?? '?'} commits old` : 'no map';
console.log(`verify:fast: ${choice.mode === 'some' ? `${choice.chosen} of ${choice.total} end-to-end tests` : choice.mode} (${mapNote})`);
for (const r of [...choice.reasons, ...(steps.deferred ? [steps.deferred] : [])]) console.log(`  · ${r}`);
if (input.passed?.leftOut) console.log(`  · ${input.passed.leftOut} changed file(s) left out: their content passed its own choice at ${input.passed.tree.slice(0, 7)} (ADR 122)`);
if (input.passedMissing) console.log(`  · the last pass's tree ${input.passedMissing.slice(0, 7)} is gone from git: choosing from the whole diff (ADR 122)`);

const run = (label: string, cmd: string, args: string[], env: NodeJS.ProcessEnv = {}) => {
  console.log(`\nverify:fast: ${label}`);
  return spawnSync(cmd, args, { cwd: repo, stdio: 'inherit', env: { ...process.env, ...env } }).status === 0;
};

const failedSteps: string[] = [];
let results: TestResult[] = [];
if (choice.mode === 'docs') {
  for (const step of docsSteps(choice)) if (!run(step, 'npm', ['run', '-s', step])) failedSteps.push(step);
} else if (!run('checks and unit tests', 'npm', ['run', '-s', 'verify:quick'], { ARCH_FAST: '1' })) failedSteps.push('verify:quick'); // ADR 122: no type-aware lint (the full run's)

// ADR 067: the browsers it is about to use launch first, or nothing below runs and the run says why.
let ranPhone = false; // ADR 174 decision 4: the phone project's tests aren't in the coverage map, so all of them run (B-45)
const browsers = failedSteps.length === 0 ? browsersFor('fast', { e2e: steps.e2e, visual: steps.visual }) : [];
const browserProblem = browserNote(checkBrowsers(repo, repo, browsers), repo);
if (browserProblem) {
  console.log(`\nverify:fast: ${browserProblem}`);
  failedSteps.push('browsers');
}

if (failedSteps.length === 0 && steps.e2e) {
  using dir = tempDir('verify-fast');
  const json = join(dir.path, 'e2e.json');
  const targets = [...choice.files, ...choice.tests]; // choose() leaves out tests in a chosen file and deleted files (R-90)
  const ok = run(`end-to-end (Chromium): ${targets.length} targets`, 'npx', ['playwright', 'test', '--project=chromium', ...targets], { E2E_JSON: json });
  const phoneJson = join(dir.path, 'phone.json');
  ranPhone = true;
  const phoneOk = run('end-to-end (the phone project, every test)', 'npx', ['playwright', 'test', '--project=phone'], { E2E_JSON: phoneJson });
  results = [...resultsFromFile(json, { passed: ok }), ...resultsFromFile(phoneJson, { passed: phoneOk })];
  // ADR 048, Q35: a test that needed its retry fails the run, and is named as flaky.
  for (const r of results.filter((x) => x.status === 'flaky')) console.log(`verify:fast: FLAKY: ${r.id} “${r.title}” failed, then passed on its retry`);
  if (!ok || !phoneOk) failedSteps.push(stepName('e2e', results));
}
const ranVisual = failedSteps.length === 0 && steps.visual;
if (ranVisual) {
  using dir = tempDir('verify-fast-visual');
  const json = join(dir.path, 'visual.json');
  // ADR 103: the stories that render a changed component, compared strictly.
  const strict = strictStories(repo);
  if (strict.length) console.log(`verify:fast: compared strictly (a component they render changed): ${strict.join(', ')}`);
  const ok = run('visual snapshots (a change the stories can see)', 'npm', ['run', '-s', 'visual'], { VISUAL_JSON: json, [STRICT_STORIES_ENV]: strict.join(',') });
  const visual = resultsFromFile(json, { passed: ok }, VISUAL_DIR);
  if (!ok) failedSteps.push(stepName('visual', visual));
}

const seconds = Math.round((Date.now() - started) / 1000);
appendRun({
  at: new Date().toISOString(), machine: hostname(), tier: 'fast', tree: input.tree, commit: input.base, mode: choice.mode,
  chosen: { tests: choice.tests, files: choice.files }, chosenCount: choice.chosen, total: choice.total, seconds,
  results, failedSteps, ranVisual, ranPhone, reasons: choice.reasons,
});
const passed = failedSteps.length === 0;
console.log(`\nverify:fast: ${passed ? 'PASSED' : `FAILED (${failedSteps.join(', ')})`} in ${seconds} s`);
if (passed) console.log('verify:fast: the full run (`npm run verify:commit`, in the background) comes after about every 6 units of product code and before the session ends (ADR 121).');
process.exit(passed ? 0 : 1);
