import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildFacts } from '../../scripts/lib/build-info';
import { git } from '../../scripts/lib/git';

describe('a build’s facts (ADR 150)', () => {
  it('[UI-82] in a git checkout: the commit’s date and short hash, as git prints them, and whether anything is uncommitted', () => {
    const facts = buildFacts({ env: {} });
    expect(facts).toEqual({
      kind: 'commit', date: git(['log', '-1', '--format=%cs']), hash: git(['rev-parse', '--short', 'HEAD']), modified: git(['status', '--porcelain']) !== '',
    });
    if (facts.kind === 'commit') expect(facts.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('[UI-82] CINNABAR_VERSION names the build, git or not; without it and without git, none, and nothing fails', () => {
    const archive = mkdtempSync(join(tmpdir(), 'cinnabar-archive-')); // a source tree that isn't a checkout
    expect(buildFacts({ env: { CINNABAR_VERSION: ' 1.2.0 ' } })).toEqual({ kind: 'named', name: '1.2.0' });
    expect(buildFacts({ env: { CINNABAR_VERSION: '1.2.0' }, cwd: archive })).toEqual({ kind: 'named', name: '1.2.0' });
    expect(buildFacts({ env: {}, cwd: archive })).toEqual({ kind: 'unknown' });
    expect(buildFacts({ env: { CINNABAR_VERSION: '  ' }, cwd: archive })).toEqual({ kind: 'unknown' }); // blank is unset
  });
});
