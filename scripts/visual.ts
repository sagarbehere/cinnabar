/**
 * npm run visual            compare Histoire stories with the committed screenshots
 * npm run visual -- --update  record new screenshots (commit them with a `visual-change:` line)
 *
 * Baselines are per platform and recorded on macOS; on CI (Linux) this is skipped.
 */
import { execFileSync } from 'node:child_process';

if (process.env.CI || process.platform !== 'darwin') {
  console.log('visual: skipped (baselines are recorded on macOS)');
  process.exit(0);
}
// Always rebuild: a stale build would compare old stories and pass.
execFileSync('npm', ['run', 'story:build', '-w', '@cinnabar/ui'], { stdio: 'inherit' });
const args = ['playwright', 'test', '-c', 'playwright.visual.config.ts', ...(process.argv.includes('--update') ? ['--update-snapshots'] : [])];
execFileSync('npx', args, { stdio: 'inherit' });
