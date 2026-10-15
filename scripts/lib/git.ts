/**
 * The one way scripts run git (docs/architecture.md §1: script helpers live in scripts/lib).
 * A failure throws, so a broken git call can never look like an empty answer; a caller that expects
 * failure (no HEAD yet, not an ancestor) says so with `allowFail` and gets null.
 */
import { execFileSync } from 'node:child_process';

export interface GitOptions {
  cwd?: string;
  allowFail?: boolean;
  /** Keep leading and trailing whitespace (a diff whose hash matters, a file's text). */
  raw?: boolean;
  /** Extra environment variables (e.g. GIT_INDEX_FILE). */
  env?: NodeJS.ProcessEnv;
}

export function git(args: string[], options: GitOptions & { allowFail: true }): string | null;
export function git(args: string[], options?: GitOptions): string;
export function git(args: string[], options: GitOptions = {}): string | null {
  try {
    const out = execFileSync('git', args, {
      cwd: options.cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], maxBuffer: 256 * 1024 * 1024, env: options.env && { ...process.env, ...options.env },
    });
    return options.raw ? out : out.trim();
  } catch (e) {
    if (options.allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed: ${(e as Error).message}`, { cause: e });
  }
}

/** Non-empty lines of a git answer. */
export const gitLines = (args: string[], options?: GitOptions): string[] => git(args, options).split('\n').filter(Boolean);

/** A path that differs from HEAD in the working tree, with git's status letter (`M`, `A`, `D`, `T`, `U`). */
export interface Change {
  status: string;
  path: string;
}

/**
 * The working tree against HEAD, untracked files included (as `A`). Renames are a delete and an add
 * (`--no-renames`), so the old path is named too.
 */
export function changesAgainstHead(cwd = process.cwd()): Change[] {
  const fields = git(['diff', '--name-status', '--no-renames', '-z', 'HEAD'], { cwd, raw: true }).split('\0').filter(Boolean);
  const tracked: Change[] = [];
  for (let i = 0; i < fields.length; i += 2) tracked.push({ status: fields[i] as string, path: fields[i + 1] as string });
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd, raw: true }).split('\0').filter(Boolean);
  return [...tracked, ...untracked.map((path) => ({ status: 'A', path }))];
}
