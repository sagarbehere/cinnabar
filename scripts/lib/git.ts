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

/** A path that differs between two states, with git's status letter (`M`, `A`, `D`, `T`, `U`). */
export interface Change {
  status: string;
  path: string;
}

/**
 * Every way scripts list what changed reads git's `--name-status --no-renames -z`: a rename is a delete
 * and an add, so the old path is named too, and `-z` keeps a path git would quote (a space, non-ASCII)
 * whole. `--name-only` named only a rename's new path (R-98; signature `name-only-outside-lib`).
 */
const NAME_STATUS = ['--name-status', '--no-renames', '-z'];

function parseNameStatus(out: string): Change[] {
  const fields = out.split('\0').filter(Boolean);
  const changes: Change[] = [];
  for (let i = 0; i < fields.length; i += 2) changes.push({ status: fields[i] as string, path: fields[i + 1] as string });
  return changes;
}

/** What differs from `from` in `to`: another commit, or `'index'` (what is staged). */
export function changedPaths(from: string, to: string, cwd = process.cwd()): Change[] {
  const sides = to === 'index' ? ['--cached', from] : [from, to];
  return parseNameStatus(git(['diff', ...NAME_STATUS, ...sides], { cwd, raw: true }));
}

/** What one commit changed against its parent (a root commit: everything in it). */
export const commitPaths = (sha: string, cwd = process.cwd()): Change[] =>
  parseNameStatus(git(['diff-tree', '--root', '--no-commit-id', '-r', ...NAME_STATUS, sha], { cwd, raw: true }));

/** The working tree against HEAD, untracked files included (as `A`). */
export function changesAgainstHead(cwd = process.cwd()): Change[] {
  const tracked = parseNameStatus(git(['diff', ...NAME_STATUS, 'HEAD'], { cwd, raw: true }));
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd, raw: true }).split('\0').filter(Boolean);
  return [...tracked, ...untracked.map((path) => ({ status: 'A', path }))];
}
