/**
 * npm run verify:fast    the check before a commit (ADR 042, ADR 205)
 *
 * The checks and every unit test (`verify:quick`); only the docs and spec checks when only docs changed (with docs/spec,
 * the unit tests too: ADR 048). No end-to-end test, phone test or snapshot runs here: they run in the full run
 * (`npm run verify:commit`), which a deploy needs (ADR 202, ADR 205). Files whose content an earlier pass on this HEAD
 * already tested are left out of the plan (ADR 122). It prints what it runs and why, and logs the run
 * (`npm run test:report`); the `pre-commit` hook refuses a tree it hasn't passed on (ADR 054).
 */
import { spawnSync } from 'node:child_process';
import { hostname } from 'node:os';
import { fastPlan } from './test-impact/fast-plan';
import { gather } from './test-impact/gather';
import { appendRun } from './test-impact/runlog';
import { waitForFullRun } from './test-impact/tier-lock';
import { REPO_ROOT as repo } from './lib/paths';

await waitForFullRun('verify:fast'); // ADR 065: never beside a full run on this machine
const started = Date.now();
const input = gather(repo);
const plan = fastPlan(input.paths);

console.log(`verify:fast: ${plan.mode} (end-to-end tests, phone tests and snapshots run in the full run, ADR 205)`);
for (const r of plan.reasons) console.log(`  · ${r}`);
if (input.passed?.leftOut)
  console.log(
    `  · ${input.passed.leftOut} changed file(s) left out: their content passed at ${input.passed.tree.slice(0, 7)} (ADR 122)`,
  );
if (input.passedMissing)
  console.log(
    `  · the last pass's tree ${input.passedMissing.slice(0, 7)} is gone from git: planning from the whole diff (ADR 122)`,
  );

const failedSteps: string[] = [];
for (const step of plan.steps) {
  console.log(`\nverify:fast: ${step}`);
  // ADR 122: verify:quick without the type-aware lint (the full run's)
  const env = step === 'verify:quick' ? { ...process.env, ARCH_FAST: '1' } : process.env;
  if (spawnSync('npm', ['run', '-s', step], { cwd: repo, stdio: 'inherit', env }).status !== 0) failedSteps.push(step);
}

const seconds = Math.round((Date.now() - started) / 1000);
appendRun({
  at: new Date().toISOString(),
  machine: hostname(),
  tier: 'fast',
  tree: input.tree,
  commit: input.head,
  mode: plan.mode,
  seconds,
  results: [],
  failedSteps,
  reasons: plan.reasons,
});
const passed = failedSteps.length === 0;
console.log(`\nverify:fast: ${passed ? 'PASSED' : `FAILED (${failedSteps.join(', ')})`} in ${seconds} s`);
if (passed)
  console.log(
    'verify:fast: the full run (`npm run verify:commit`, in the background) comes after about every 6 units of product code, before a deploy and before the session ends (ADR 121, ADR 205).',
  );
process.exit(passed ? 0 : 1);
