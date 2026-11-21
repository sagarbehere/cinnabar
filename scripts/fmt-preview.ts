/**
 * npm run fmt:preview [-- --no-format]
 *
 * Shows what formatting would do to the size limits, without touching this checkout (ADR 215). It copies the
 * checkout, uncommitted changes included, into a scratch worktree, formats it with Prettier and runs arch:check
 * there. With --no-format it skips the formatting, which shows that the copy itself counts as this checkout does.
 */
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readdirSync, readlinkSync, rmSync, symlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { changesAgainstHead, git } from './lib/git';
import { REPO_ROOT as repo } from './lib/paths';
import { tempDir } from './lib/temp-dir';

/** The workspace packages link to the folders beside them, so the copy links to its own; the rest to this checkout's. */
const WORKSPACE_SCOPE = '@cinnabar';

function lines(out: string): string[] {
  return out.split('\n').filter(Boolean);
}

/** The copy gets this checkout's uncommitted state, staged or not (against HEAD): changed and new files copied, deleted ones removed. */
function overlay(copy: string): void {
  for (const { status, path } of changesAgainstHead(repo)) {
    if (status === 'D') {
      rmSync(join(copy, path), { force: true });
      continue;
    }
    mkdirSync(dirname(join(copy, path)), { recursive: true });
    copyFileSync(join(repo, path), join(copy, path));
  }
}

/** node_modules for the copy: every package linked to this checkout's install, the workspace's to the copy's own folders. */
function linkModules(copy: string): void {
  const from = join(repo, 'node_modules');
  const to = join(copy, 'node_modules');
  mkdirSync(to);
  for (const name of readdirSync(from)) {
    if (name !== WORKSPACE_SCOPE) {
      symlinkSync(join(from, name), join(to, name));
      continue;
    }
    mkdirSync(join(to, name));
    for (const pkg of readdirSync(join(from, name)))
      symlinkSync(readlinkSync(join(from, name, pkg)), join(to, name, pkg));
  }
}

/** arch:check's lines naming a count over the baseline, in the copy. */
function overBaseline(copy: string): Set<string> {
  const result = spawnSync(join(repo, 'node_modules/.bin/tsx'), ['scripts/arch/check.ts'], {
    cwd: copy,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  return new Set(lines(`${result.stdout}\n${result.stderr}`).filter((l) => l.includes('(baseline ')));
}

function format(copy: string): void {
  const result = spawnSync(join(repo, 'node_modules/.bin/prettier'), ['--write', '--log-level', 'warn', '.'], {
    cwd: copy,
    stdio: 'inherit',
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`prettier exited with ${result.status}`);
}

/**
 * The counts formatting raises: arch:check in the copy before and after formatting, compared with each other, since a
 * copy counts a few things differently from the checkout (packages resolve outside it; see --no-format).
 */
function preview(formatting: boolean): number {
  using dir = tempDir('fmt-preview');
  const copy = join(dir.path, 'tree');
  git(['worktree', 'add', '--detach', copy, 'HEAD'], { cwd: repo });
  try {
    overlay(copy);
    linkModules(copy);
    const before = overBaseline(copy);
    if (!formatting) return report([...before], 'over the baseline in the copy, unformatted');
    format(copy);
    return report(
      [...overBaseline(copy)].filter((l) => !before.has(l)),
      'raised by formatting',
    );
  } finally {
    git(['worktree', 'remove', '--force', copy], { cwd: repo });
  }
}

function report(found: string[], what: string): number {
  for (const line of found) console.log(line);
  console.log(`fmt:preview: ${found.length} count(s) ${what}.`);
  return found.length === 0 ? 0 : 1;
}

process.exitCode = preview(!process.argv.includes('--no-format'));
