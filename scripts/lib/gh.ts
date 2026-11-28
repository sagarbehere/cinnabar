/**
 * The one way scripts run GitHub's `gh` (as `git.ts` is git's). A failure throws, with what gh said, so a broken call
 * (signed out, offline, a renamed repository) never reads as an empty answer; the one answer a caller expects to be
 * absent, a release not made yet, is `releaseState`'s null.
 */
import { spawnSync } from 'node:child_process';
import { REPO_ROOT } from './paths';

/** A finished `gh` run: its exit status and what it printed. */
export interface GhRun {
  status: number | null;
  stdout: string;
  stderr: string;
}

/** Runs `gh` with `args` in the repository, its output captured. */
export type GhExec = (args: readonly string[]) => GhRun;

const spawnGh: GhExec = (args) => {
  const r = spawnSync('gh', args, { cwd: REPO_ROOT, encoding: 'utf8' });
  if (r.error) throw new Error(`gh ${args.join(' ')} couldn't start: ${r.error.message}`, { cause: r.error });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
};

const failed = (args: readonly string[], r: GhRun) =>
  new Error(`gh ${args.join(' ')} failed (${r.status ?? 'killed'}): ${r.stderr.trim()}`);

/** `gh`'s answer, as it printed it; a failure throws. */
export function ghRead(args: readonly string[], exec: GhExec = spawnGh): string {
  const r = exec(args);
  if (r.status !== 0) throw failed(args, r);
  return r.stdout;
}

/** What gh says when the release asked for doesn't exist. */
const NOT_FOUND = /^release not found\b/im;

/** `gh release view` with `args`: its answer, or null when the release doesn't exist yet; any other failure throws. */
export function releaseState(args: readonly string[], exec: GhExec = spawnGh): string | null {
  const r = exec(args);
  if (r.status === 0) return r.stdout;
  if (NOT_FOUND.test(r.stderr)) return null;
  throw failed(args, r);
}

/** `gh` with `args`, its output on the console (a release made, uploaded, published); a failure throws. */
export function ghRun(args: readonly string[]): void {
  const r = spawnSync('gh', args, { cwd: REPO_ROOT, stdio: 'inherit' });
  if (r.error) throw new Error(`gh ${args.join(' ')} couldn't start: ${r.error.message}`, { cause: r.error });
  if (r.status !== 0) throw new Error(`gh ${args.join(' ')} failed (${r.status ?? 'killed'})`);
}
