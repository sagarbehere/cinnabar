/**
 * npm run visual            compare Histoire stories with the committed screenshots
 * npm run visual -- --update  record new screenshots (commit them with a `visual-change:` line); the
 *                             stories that render a component changed since the last push (committed
 *                             or not) or since the last passing full run are compared strictly, so a change
 *                             to them is never kept stale (ADR 110, D159: the full run compares the same)
 *
 * Baselines are per platform and recorded on macOS; on CI (Linux) this is skipped.
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { comparesSnapshots } from './lib/machine-reach';
import { REPO_ROOT } from './lib/paths';
import { EMPTY_REPORT } from './test-impact/runlog';
import { strictStories, visualRun } from './test-impact/strict-snapshots';

if (!comparesSnapshots({ platform: process.platform, ci: Boolean(process.env.CI) })) {
  console.log('visual: skipped (baselines are recorded on macOS)');
  // A report with no test in it, as the runs that read one expect from a step that passed (resultsFromFile).
  if (process.env.VISUAL_JSON) writeFileSync(process.env.VISUAL_JSON, EMPTY_REPORT);
  process.exit(0);
}
// Always rebuild: a stale build would compare old stories and pass.
execFileSync('npm', ['run', 'story:build', '-w', '@cinnabar/ui'], { cwd: REPO_ROOT, stdio: 'inherit' });
const run = visualRun(process.argv, () => strictStories(REPO_ROOT)); // R-225: the repository's, whatever the working directory
for (const [name, stories] of Object.entries(run.env))
  console.log(`visual: compared strictly (${name}): ${stories || 'none, no component changed'}`);
execFileSync('npx', ['playwright', 'test', '--config', 'playwright.visual.config.ts', ...run.args], {
  cwd: REPO_ROOT,
  stdio: 'inherit',
  env: { ...process.env, ...run.env },
});
