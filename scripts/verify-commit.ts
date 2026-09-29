/**
 * npm run verify:commit [-- <commit>]   run the full `npm run verify` on a commit (default HEAD)
 *
 * For the VPS, where a full verify takes ~11 minutes (docs/progress.md): it runs in a separate
 * checkout, so work continues in this one without the run testing half-finished edits. The
 * checkout (VERIFY_DIR, default ~/cinnabar-verify) is cloned once and reused; dependencies are
 * reinstalled only when package-lock.json changed. It uses the E2E port (1420), so don't run E2E
 * tests in this checkout until it finishes. Output goes to <VERIFY_DIR>/verify-<sha>.log.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, openSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const git = (args: string[], cwd?: string) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const here = git(['rev-parse', '--show-toplevel']);
const sha = git(['rev-parse', `${process.argv[2] ?? 'HEAD'}^{commit}`]);
const dir = process.env.VERIFY_DIR ?? join(homedir(), 'cinnabar-verify');

if (!existsSync(join(dir, '.git'))) execFileSync('git', ['clone', '-q', here, dir], { stdio: 'inherit' });
// Fetch from this checkout, so a commit that isn't pushed yet can be verified too.
git(['fetch', '-q', here, '+refs/heads/*:refs/remotes/source/*', 'HEAD'], dir);
git(['checkout', '-q', '--detach', sha], dir);

const lockHash = createHash('sha256').update(readFileSync(join(dir, 'package-lock.json'))).digest('hex');
const stamp = join(dir, 'node_modules', '.verify-commit-lock-hash');
if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== lockHash) {
  execFileSync('npm', ['ci', '--no-audit', '--no-fund'], { cwd: dir, stdio: 'inherit' });
  writeFileSync(stamp, lockHash);
}

const log = join(dir, `verify-${sha.slice(0, 7)}.log`);
console.log(`verify:commit: ${sha.slice(0, 7)} in ${dir}, log ${log}`);
const started = Date.now();
const out = openSync(log, 'w');
const { status } = spawnSync('npm', ['run', 'verify'], { cwd: dir, stdio: ['ignore', out, out] });
const minutes = ((Date.now() - started) / 60_000).toFixed(1);
console.log(`verify:commit: ${sha.slice(0, 7)} ${status === 0 ? 'PASSED' : 'FAILED'} in ${minutes} min`);
process.exit(status ?? 1);
