import { mkdirSync, unlinkSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  changedPaths,
  changesAgainstHead,
  changesAgainstUpstream,
  commitPaths,
  git,
  commitExists,
  fileAt,
  isAncestor,
  treeExists,
} from './git';
import { testDir } from '../../tests/setup/test-dir';

describe('the working tree against HEAD', () => {
  it('names changed, deleted and untracked files, a rename as a delete and an add, and a path with a space whole', () => {
    const repo = testDir('git-changes');
    for (const f of ['kept.ts', 'changed.ts', 'gone.ts', 'old name.ts']) writeFileSync(join(repo, f), f);
    git(['init', '-q'], { cwd: repo });
    git(['add', '.'], { cwd: repo });
    git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base'], { cwd: repo });
    expect(changesAgainstHead(repo)).toEqual([]);
    writeFileSync(join(repo, 'changed.ts'), 'new');
    unlinkSync(join(repo, 'gone.ts'));
    renameSync(join(repo, 'old name.ts'), join(repo, 'new name.ts'));
    git(['add', 'new name.ts', 'old name.ts'], { cwd: repo }); // staged, so git could see it as a rename
    writeFileSync(join(repo, 'added.ts'), 'added');
    expect(changesAgainstHead(repo)).toEqual([
      { status: 'M', path: 'changed.ts' },
      { status: 'D', path: 'gone.ts' },
      { status: 'A', path: 'new name.ts' },
      { status: 'D', path: 'old name.ts' },
      { status: 'A', path: 'added.ts' },
    ]);
  });
});

describe('the working tree against what is pushed', () => {
  it('names what is committed and not pushed, and what is not committed; without an upstream, what HEAD has not', () => {
    const repo = testDir('git-upstream');
    const commit = (m: string) =>
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', m], { cwd: repo });
    for (const f of ['pushed.ts', 'committed.ts', 'working.ts']) writeFileSync(join(repo, f), f);
    git(['init', '-q', '-b', 'main'], { cwd: repo });
    git(['add', '.'], { cwd: repo });
    commit('base');
    git(['branch', 'pushed'], { cwd: repo }); // stands in for origin/main
    writeFileSync(join(repo, 'committed.ts'), 'new');
    git(['add', '.'], { cwd: repo });
    commit('not pushed');
    writeFileSync(join(repo, 'working.ts'), 'new');
    expect(changesAgainstUpstream(repo)).toEqual([{ status: 'M', path: 'working.ts' }]); // no upstream yet: HEAD's
    git(['branch', '--set-upstream-to=pushed'], { cwd: repo });
    expect(changesAgainstUpstream(repo)).toEqual([
      { status: 'M', path: 'committed.ts' },
      { status: 'M', path: 'working.ts' },
    ]);
    expect(changesAgainstHead(repo)).toEqual([{ status: 'M', path: 'working.ts' }]);
  });
});

describe('what changed between commits, in the index and in one commit (R-98)', () => {
  it('names a rename out of packages/ as a delete and an add, and a non-ASCII path whole', () => {
    const repo = testDir('git-paths');
    const commit = (m: string) =>
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', m], { cwd: repo });
    mkdirSync(join(repo, 'packages/core/src'), { recursive: true });
    mkdirSync(join(repo, 'scripts'));
    writeFileSync(join(repo, 'packages/core/src/a.ts'), 'a');
    git(['init', '-q'], { cwd: repo });
    git(['add', '.'], { cwd: repo });
    commit('base');
    const base = git(['rev-parse', 'HEAD'], { cwd: repo });
    git(['mv', 'packages/core/src/a.ts', 'scripts/a.ts'], { cwd: repo });
    writeFileSync(join(repo, 'scripts/naïve café.ts'), 'b');
    git(['add', '.'], { cwd: repo });
    const moved = [
      { status: 'D', path: 'packages/core/src/a.ts' },
      { status: 'A', path: 'scripts/a.ts' },
      { status: 'A', path: 'scripts/naïve café.ts' },
    ];
    expect(changedPaths('HEAD', 'index', repo)).toEqual(moved);
    commit('move');
    expect(changedPaths(base, 'HEAD', repo)).toEqual(moved);
    expect(commitPaths('HEAD', repo)).toEqual(moved);
    expect(commitPaths(base, repo)).toEqual([{ status: 'A', path: 'packages/core/src/a.ts' }]); // a root commit: everything in it
  });
});

describe('a git call that fails (R-24, R-121)', () => {
  it('throws, so spec:check and the review gate never read a failure as "nothing changed"; allowFail says null', () => {
    const notRepo = testDir('git-none');
    expect(() => changesAgainstHead(notRepo)).toThrow(/^git .* failed/);
    expect(() => changedPaths('HEAD~1', 'HEAD', notRepo)).toThrow(/^git diff .* failed/);
    expect(git(['rev-parse', 'HEAD'], { cwd: notRepo, allowFail: true })).toBeNull();
  });
});

describe('yes-or-no questions (R-166)', () => {
  it('an ancestor, a commit that exists: yes or no by the exit status; a bad name or no repository throws, never "no"', () => {
    const repo = testDir('git-asks');
    git(['init', '-q'], { cwd: repo });
    expect(commitExists('HEAD', repo)).toBe(false); // no commit yet
    const commit = (m: string) =>
      git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', m], { cwd: repo });
    commit('a');
    const a = git(['rev-parse', 'HEAD'], { cwd: repo });
    commit('b');
    expect([isAncestor(a, 'HEAD', repo), isAncestor('HEAD', a, repo)]).toEqual([true, false]);
    const gone = '0000000000000000000000000000000000000001'; // a full sha: unpeeled, rev-parse --verify says yes
    expect([
      commitExists(a, repo),
      commitExists(gone, repo),
      treeExists(`${a}^{tree}`, repo),
      treeExists(gone, repo),
    ]).toEqual([true, false, true, false]);
    expect(isAncestor(gone, 'HEAD', repo)).toBe(false); // a recorded commit since pruned
    expect(() => isAncestor(a, 'no-such-name', repo)).toThrow(/merge-base/);
    expect(() => commitExists('HEAD', tmpdir())).toThrow(/rev-parse/);
  });
});

describe('a file as a commit holds it (R-223)', () => {
  it('its text; null for a ref that names no commit or a path the tree lacks; a broken repository throws, never "no file"', () => {
    const repo = testDir('git-file-at');
    git(['init', '-q'], { cwd: repo });
    writeFileSync(join(repo, 'baseline.json'), '{"a":1}\n');
    git(['add', '.'], { cwd: repo });
    git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'base'], { cwd: repo });
    expect([
      fileAt('HEAD', 'baseline.json', repo),
      fileAt('HEAD', 'missing.json', repo),
      fileAt('MERGE_HEAD', 'baseline.json', repo),
    ]).toEqual(['{"a":1}', null, null]);
    expect(() => fileAt('HEAD', 'baseline.json', tmpdir())).toThrow(/rev-parse/);
  });
});
