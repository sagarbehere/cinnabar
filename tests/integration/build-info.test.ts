import { describe, expect, it } from 'vitest';
import { buildFacts } from '../../scripts/lib/build-info';
import { git } from '../../scripts/lib/git';
import { BUILD_REWRITES } from '../../scripts/lib/testflight';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { testDir } from '../setup/test-dir';

describe('a build’s facts (ADR 150, ADR 235)', () => {
  it('[UI-82] in a git checkout: the count of commits to it (the build number) and its short hash, as git prints them, and whether anything is uncommitted', () => {
    const facts = buildFacts({ env: {} });
    expect(facts).toEqual({
      kind: 'commit',
      count: Number(git(['rev-list', '--count', 'HEAD'])),
      hash: git(['rev-parse', '--short', 'HEAD']),
      modified: git(['status', '--porcelain', '--', ':(top)', `:(top,exclude)${BUILD_REWRITES}`]) !== '',
    });
    if (facts.kind === 'commit') expect(Number.isSafeInteger(facts.count) && facts.count > 0).toBe(true);
  });

  it('[UI-82] CINNABAR_VERSION names the build, git or not; without it and without git, none, and nothing fails', () => {
    const archive = testDir('archive'); // a source tree that isn't a checkout
    expect(buildFacts({ env: { CINNABAR_VERSION: ' 1.2.0 ' } })).toEqual({ kind: 'named', name: '1.2.0' });
    expect(buildFacts({ env: { CINNABAR_VERSION: '1.2.0' }, cwd: archive })).toEqual({ kind: 'named', name: '1.2.0' });
    expect(buildFacts({ env: {}, cwd: archive })).toEqual({ kind: 'unknown' });
    expect(buildFacts({ env: { CINNABAR_VERSION: '  ' }, cwd: archive })).toEqual({ kind: 'unknown' }); // blank is unset
  });

  it('[UI-82] a change only in the Xcode project an iOS build rewrites is not "modified"; any other change is, read from any folder', () => {
    const repo = testDir('checkout');
    const at = { cwd: repo };
    git(['init', '-q'], at);
    mkdirSync(join(repo, BUILD_REWRITES), { recursive: true });
    mkdirSync(join(repo, 'apps/app/src'), { recursive: true });
    writeFileSync(join(repo, BUILD_REWRITES, 'project.pbxproj'), 'team: none\n');
    writeFileSync(join(repo, 'apps/app/src/main.ts'), 'one\n');
    git(['add', '-A'], at);
    git(['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-qm', 'one'], at);
    writeFileSync(join(repo, BUILD_REWRITES, 'project.pbxproj'), 'team: X\n'); // what `tauri ios build` writes first
    const inApp = join(repo, 'apps/app'); // where the web build runs
    expect(buildFacts({ env: {}, cwd: inApp })).toMatchObject({ kind: 'commit', modified: false });
    writeFileSync(join(repo, 'apps/app/src/main.ts'), 'two\n');
    expect(buildFacts({ env: {}, cwd: inApp })).toMatchObject({ kind: 'commit', modified: true });
  });
});
