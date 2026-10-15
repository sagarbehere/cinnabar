import { mkdtempSync, rmSync, unlinkSync, writeFileSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { changesAgainstHead, git } from './git';

describe('the working tree against HEAD', () => {
  it('names changed, deleted and untracked files, a rename as a delete and an add, and a path with a space whole', () => {
    const repo = mkdtempSync(join(tmpdir(), 'git-changes-'));
    try {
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
        { status: 'M', path: 'changed.ts' }, { status: 'D', path: 'gone.ts' }, { status: 'A', path: 'new name.ts' }, { status: 'D', path: 'old name.ts' },
        { status: 'A', path: 'added.ts' },
      ]);
    } finally {
      rmSync(repo, { recursive: true, force: true });
    }
  });
});
