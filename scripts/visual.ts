/**
 * npm run visual            compare Histoire stories with the committed screenshots
 * npm run visual -- --update  record new screenshots (commit them with a `visual-change:` line)
 *
 * Baselines are per platform and recorded on macOS; on CI (Linux) this is skipped.
 */
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';

if (process.env.CI || process.platform !== 'darwin') {
  console.log('visual: skipped (baselines are recorded on macOS)');
  process.exit(0);
}
if (!existsSync('.histoire/dist/histoire.json')) execFileSync('npm', ['run', 'story:build', '-w', '@cmtodo/ui'], { stdio: 'inherit' });
const args = ['playwright', 'test', '-c', 'playwright.visual.config.ts', ...(process.argv.includes('--update') ? ['--update-snapshots'] : [])];
execFileSync('npx', args, { stdio: 'inherit' });
