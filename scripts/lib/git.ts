/**
 * The one way scripts run git (docs/owners.md: script helpers live in scripts/lib).
 * A failure throws, so a broken git call can never look like an empty answer; a caller that expects
 * failure (no upstream, a value that may be unset) says so with `allowFail` and gets null. A yes/no question
 * (an ancestor, an object that exists) is `isAncestor`, `commitExists` or `treeExists`, which read the exit status.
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
      cwd: options.cwd,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 256 * 1024 * 1024,
      env: options.env && { ...process.env, ...options.env },
    });
    return options.raw ? out : out.trim();
  } catch (e) {
    if (options.allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed: ${(e as Error).message}`, { cause: e });
  }
}

/**
 * R-166: a git question answered by its exit status: 0 yes, 1 no. Anything else (128: a bad object name, no
 * repository) throws, so a broken repository never reads as "no".
 */
function gitAsks(args: string[], cwd: string): boolean {
  try {
    execFileSync('git', args, { cwd, stdio: 'ignore' });
    return true;
  } catch (e) {
    if ((e as { status?: number }).status === 1) return false;
    throw new Error(`git ${args.join(' ')} failed: ${(e as Error).message}`, { cause: e });
  }
}

/** Whether `rev` names a commit this repository holds (peeled: an unpeeled full sha "verifies" though absent). */
export const commitExists = (rev: string, cwd = process.cwd()): boolean =>
  gitAsks(['rev-parse', '--verify', '-q', `${rev}^{commit}`], cwd);

/** Whether `rev` names a tree this repository holds. */
export const treeExists = (rev: string, cwd = process.cwd()): boolean =>
  gitAsks(['rev-parse', '--verify', '-q', `${rev}^{tree}`], cwd);

/**
 * Whether commit `a` is `b` or an ancestor of it. An `a` git doesn't hold (a recorded commit since amended and
 * pruned, or a misspelt name) is not; a bad `b` or a broken repository throws.
 */
export const isAncestor = (a: string, b: string, cwd = process.cwd()): boolean =>
  commitExists(a, cwd) && gitAsks(['merge-base', '--is-ancestor', a, b], cwd);

/**
 * A file's text as `ref` holds it: null when `ref` names no commit (MERGE_HEAD with no merge going) or its tree has no such
 * file; any other failure (a broken repository) throws, so a check never reads it as "no file" (R-223).
 */
export function fileAt(ref: string, path: string, cwd = process.cwd()): string | null {
  if (!commitExists(ref, cwd)) return null;
  if (!git(['ls-tree', '--full-tree', ref, '--', path], { cwd })) return null; // the path from the root, as `show ref:path` reads it
  return git(['show', `${ref}:${path}`], { cwd });
}

/** Non-empty lines of a git answer. */
export const gitLines = (args: string[], options?: GitOptions): string[] =>
  git(args, options).split('\n').filter(Boolean);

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
  for (let i = 0; i < fields.length; i += 2)
    changes.push({ status: fields[i] as string, path: fields[i + 1] as string });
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

/** The working tree against `ref`, untracked files included (as `A`). */
function changesAgainst(ref: string, cwd: string): Change[] {
  const tracked = parseNameStatus(git(['diff', ...NAME_STATUS, ref], { cwd, raw: true }));
  const untracked = git(['ls-files', '--others', '--exclude-standard', '-z'], { cwd, raw: true })
    .split('\0')
    .filter(Boolean);
  return [...tracked, ...untracked.map((path) => ({ status: 'A', path }))];
}

/** The working tree against HEAD, untracked files included (as `A`). */
export const changesAgainstHead = (cwd = process.cwd()): Change[] => changesAgainst('HEAD', cwd);

/**
 * The working tree against what is pushed (where HEAD left its upstream), untracked files included: the commits not yet
 * pushed and what isn't committed. Without an upstream, against HEAD. `npm run visual -- --update` reads it, so a change
 * already committed is still compared strictly (the owner, 2026-10-31: re-recording missed a committed icon change).
 */
export function changesAgainstUpstream(cwd = process.cwd()): Change[] {
  const upstream = git(['rev-parse', '--verify', '--quiet', '@{u}'], { cwd, allowFail: true });
  return changesAgainst(upstream ? git(['merge-base', 'HEAD', upstream], { cwd }) : 'HEAD', cwd);
}

/** The commits after `base` up to HEAD, newest first, each with its subject line. */
export const commitsSince = (base: string, cwd = process.cwd()): { sha: string; subject: string }[] =>
  gitLines(['log', '--format=%H%x09%s', `${base}..HEAD`], { cwd }).map((line) => {
    const tab = line.indexOf('\t');
    return { sha: line.slice(0, tab), subject: line.slice(tab + 1) };
  });
