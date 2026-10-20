import { describe, expect, it } from 'vitest';
import { gitLines } from '../lib/git';
import { parseDiff, testFiles, workspaceExports } from './gather';

describe('reading git diff -U0 (ADR 042)', () => {
  it('files, statuses and hunks with their old and new lines', () => {
    const diff = [
      'diff --git a/apps/app/src/store.ts b/apps/app/src/store.ts', 'index 1..2 100644', '--- a/apps/app/src/store.ts', '+++ b/apps/app/src/store.ts',
      '@@ -15 +15 @@ x', '-  old();', '+  new();', '@@ -30,0 +31,2 @@', '+  a();', '+  b();',
      'diff --git a/x.ts b/x.ts', 'new file mode 100644', '--- /dev/null', '+++ b/x.ts', '@@ -0,0 +1 @@', '+x',
      'diff --git a/old.ts b/new.ts', 'similarity index 90%', 'rename from old.ts', 'rename to new.ts',
      'diff --git a/gone.ts b/gone.ts', 'deleted file mode 100644', '--- a/gone.ts', '+++ /dev/null', '@@ -1 +0,0 @@', '-y',
    ].join('\n');
    const c = parseDiff(diff);
    expect(c.map((x) => [x.path, x.status, x.oldPath])).toEqual([
      ['apps/app/src/store.ts', 'modified', undefined], ['x.ts', 'added', undefined], ['new.ts', 'renamed', 'old.ts'], ['gone.ts', 'deleted', 'gone.ts'],
    ]);
    expect(c[0]?.hunks).toEqual([
      { oldStart: 15, oldCount: 1, newStart: 15, newCount: 1, removed: ['  old();'], added: ['  new();'] },
      { oldStart: 30, oldCount: 0, newStart: 31, newCount: 2, removed: [], added: ['  a();', '  b();'] },
    ]);
  });
});

describe('what the specs in this repo load in Node (ADR 058)', () => {
  it('reads the workspace exports and resolves every spec, through its helpers', async () => {
    const { fileURLToPath } = await import('node:url');
    const repo = fileURLToPath(new URL('../../', import.meta.url));
    expect(workspaceExports(repo)['@cinnabar/core/seed']).toBe('packages/core/src/seed/index.ts');
    const { nodeLoads } = testFiles(repo);
    expect(Object.keys(nodeLoads).length).toBeGreaterThan(30);
    for (const loads of Object.values(nodeLoads)) expect(loads).toContain('tests/e2e/support/fixtures.ts');
    // [UI-29] builds its dataset in Node: the stand-in is part of that spec, and only of specs that build data.
    expect(nodeLoads['tests/e2e/large-list.spec.ts']).toContain('packages/storage/src/sqlite-adapter.ts');
    expect(nodeLoads['tests/e2e/layout.spec.ts']).not.toContain('packages/storage/src/sqlite-adapter.ts');
  });
});

describe('the specs the chooser knows (review F1 of 1c15825)', () => {
  it('are every spec under tests/e2e, tracked or new, in subfolders too: one it doesn’t know reads as deleted', async () => {
    const { fileURLToPath } = await import('node:url');
    const repo = fileURLToPath(new URL('../../', import.meta.url));
    const specs = Object.keys(testFiles(repo).testSources).filter((f) => f.endsWith('.spec.ts')).sort();
    expect(specs.length).toBeGreaterThan(30);
    expect(specs).toEqual(gitLines(['ls-files', '--cached', '--others', '--exclude-standard', 'tests/e2e/**.spec.ts'], { cwd: repo }).sort());
  });
});

describe('the map’s age (R-90, R-166)', () => {
  it('counts commits behind HEAD; a commit off the branch, or one git no longer holds, is null, not a crash', async () => {
    const { mkdtempSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const { join } = await import('node:path');
    const { git } = await import('../lib/git');
    const { mapAge } = await import('./gather');
    const repo = mkdtempSync(join(tmpdir(), 'map-age-'));
    try {
      git(['init', '-q'], { cwd: repo });
      const commit = (m: string) => {
        git(['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '--allow-empty', '-m', m], { cwd: repo });
        return git(['rev-parse', 'HEAD'], { cwd: repo });
      };
      const a = commit('a');
      commit('b');
      const branch = git(['branch', '--show-current'], { cwd: repo });
      git(['checkout', '-q', '--orphan', 'other'], { cwd: repo });
      const off = commit('off');
      git(['checkout', '-q', branch], { cwd: repo });
      expect([mapAge(repo, a), mapAge(repo, off), mapAge(repo, '0000000000000000000000000000000000000001')]).toEqual([1, null, null]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
