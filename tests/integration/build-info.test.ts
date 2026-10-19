import { describe, expect, it } from 'vitest';
import { buildFacts } from '../../scripts/lib/build-info';
import { git as runGit } from '../../scripts/lib/git';

describe('a build’s facts (ADR 150)', () => {
  it('[UI-82] the checked-out commit’s date and short hash, as git prints them, and whether anything is uncommitted', () => {
    const facts = buildFacts();
    const git = (...args: string[]) => runGit(args);
    expect(facts.hash).toBe(git('rev-parse', '--short', 'HEAD'));
    expect(facts.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(facts.date).toBe(git('log', '-1', '--format=%cs'));
    expect(facts.modified).toBe(git('status', '--porcelain') !== '');
  });
});
