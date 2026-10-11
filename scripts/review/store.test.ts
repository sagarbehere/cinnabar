import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { git } from '../lib/git';
import { loadReview, logReview, pushBase, rangeHash, rangeMessages, rangePaths, readReviewLog, saveReview } from './store';

// Throwaway repositories: a bare "origin" and a working clone with no hooks installed.
const root = mkdtempSync(join(tmpdir(), 'review-store-'));
const origin = join(root, 'origin.git');
const work = join(root, 'work');
const run = (cwd: string, ...args: string[]) => git(['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, raw: true });
const commit = (path: string, text: string, message: string) => {
  writeFileSync(join(work, path), text);
  run(work, 'add', '-A');
  run(work, 'commit', '-q', '-m', message);
};

beforeAll(() => {
  run(root, 'init', '-q', '--bare', '-b', 'main', origin);
  run(root, 'clone', '-q', origin, work);
  run(work, 'checkout', '-q', '-b', 'main');
  commit('README.md', 'x\n', 'first');
  run(work, 'push', '-q', '-u', 'origin', 'main');
  execFileSync('mkdir', ['-p', join(work, 'packages/core/src')]);
  commit('packages/core/src/a.ts', 'export const a = 1;\n', 'feat: a');
  commit('packages/core/src/a.ts', 'export const a = 2;\n', 'fix: a\n\nreview-deferred: F1 — covered by R-15');
  process.env.TEST_IMPACT_DIR = join(root, 'impact');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

describe('what review:record and the pre-push hook look at (ADR 047)', () => {
  it('both hash the same diff: record from the upstream, the hook from the remote commit git hands it', () => {
    const head = git(['rev-parse', 'HEAD'], { cwd: work });
    const remote = git(['rev-parse', 'origin/main'], { cwd: work });
    const recorded = { base: pushBase(work), head };
    const hooked = { base: git(['merge-base', remote, head], { cwd: work }), head };
    expect(recorded.base).toBe(remote);
    expect(rangeHash(work, recorded)).toBe(rangeHash(work, hooked));
  });

  it('reads the unpushed paths and every commit message in the range', () => {
    const range = { base: pushBase(work), head: git(['rev-parse', 'HEAD'], { cwd: work }) };
    expect(rangePaths(work, range)).toEqual(['packages/core/src/a.ts']);
    const messages = rangeMessages(work, range);
    expect(messages).toMatch(/feat: a/);
    expect(messages).toMatch(/review-deferred: F1 — covered by R-15/);
  });

  it('a new commit changes the hash, so it needs a new review', () => {
    const before = { base: pushBase(work), head: git(['rev-parse', 'HEAD'], { cwd: work }) };
    const hash = rangeHash(work, before);
    commit('packages/core/src/a.ts', 'export const a = 3;\n', 'fix: again');
    expect(rangeHash(work, { base: pushBase(work), head: git(['rev-parse', 'HEAD'], { cwd: work }) })).not.toBe(hash);
  });

  it('keeps a review per diff in the git directory, and logs it for test:report', () => {
    const review = { head: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', verdict: 'clean' as const, summary: 's', findings: [] };
    saveReview(work, 'abc', review);
    expect(loadReview(work, 'abc')).toMatchObject(review);
    expect(loadReview(work, 'def')).toBeNull();
    logReview({ at: '2026-10-01T00:00:00Z', base: 'b', head: 'h', lines: 12, verdict: 'clean', findings: 0, blocking: 0 });
    expect(readReviewLog().at(-1)).toMatchObject({ lines: 12, verdict: 'clean' });
  });
});
