import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  coveringHeads,
  deferralProblem,
  remoteAheadProblem,
  deferrals,
  gateProblems,
  laterFixes,
  KINDS,
  pushedRanges,
  resultProblems,
  type Finding,
  type ReviewResult,
  headProblem,
  recordProblems,
} from './lib';
import { REPO_ROOT } from '../lib/paths';

const finding = (id: string, severity: Finding['severity']): Finding => ({
  id,
  kind: 'owner',
  severity,
  file: 'a.ts',
  line: 1,
  finding: 'x',
  fix: 'y',
});
const HEAD = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const review = (findings: Finding[]): ReviewResult => ({
  head: HEAD,
  verdict: findings.some((f) => f.severity !== 'note') ? 'findings' : 'clean',
  summary: 's',
  findings,
});
const gate = (o: Partial<Parameters<typeof gateProblems>[0]>) =>
  gateProblems({
    paths: ['packages/core/src/a.ts'],
    messages: 'feat: x',
    review: null,
    backlog: '- **B-03** a guard',
    ...o,
  });

describe('the review gate before a push (ADR 046, ADR 047)', () => {
  it('needs a review recorded for the pushed diff when product code changes', () => {
    expect(gate({})[0]).toMatch(/no review of its exact diff/);
    expect(gate({ review: review([]) })).toEqual([]);
    expect(gate({ paths: ['apps/app/src/store.ts', 'docs/x.md'] })[0]).toMatch(/no review/);
  });

  it('lets pushes through without a review when they change no product code: docs, tests, scripts, config', () => {
    expect(gate({ paths: ['docs/adr/047.md', 'docs/progress.md'] })).toEqual([]);
    expect(
      gate({
        paths: ['scripts/arch/check.ts', 'tests/e2e/inbox.spec.ts', 'packages/core/src/tasks.test.ts', 'lefthook.yml'],
      }),
    ).toEqual([]);
    expect(gate({ paths: [] })).toEqual([]);
  });

  it('refuses a blocker; a should-fix must be fixed or deferred in a commit message of the range; notes pass', () => {
    expect(gate({ review: review([finding('F1', 'blocker')]) })[0]).toMatch(/F1 is a blocker/);
    expect(gate({ review: review([finding('F2', 'should-fix')]) })[0]).toMatch(/F2 .* neither fixed nor deferred/);
    expect(
      gate({
        review: review([finding('F2', 'should-fix')]),
        messages: 'feat: x\n\nfix: y\n\nreview-deferred: F2 — B-03: the guard there',
      }),
    ).toEqual([]);
    expect(
      gate({
        review: review([finding('F2', 'should-fix')]),
        messages: 'review-deferred: F2 — not a problem because x',
      }),
    ).toEqual([]);
    expect(
      gate({ review: review([finding('F2', 'should-fix')]), messages: 'review-deferred: F2 — covered by R-15' })[0],
    ).toMatch(/F2's deferral names no docs\/backlog.md entry/);
    expect(
      gate({ review: review([finding('F2', 'should-fix')]), messages: 'review-deferred: F2 — B-99: later' })[0],
    ).toMatch(/names B-99, which docs\/backlog.md doesn't have/);
    expect(gate({ review: review([finding('F3', 'note')]) })).toEqual([]);
  });

  it('a review also covers the commits after it that change no product code; one that does needs a new review (the owner, 2026-10-18)', () => {
    const docs = { sha: 'd', paths: ['docs/adr/094.md'] };
    const test = { sha: 't', paths: ['packages/core/src/x.test.ts', 'scripts/review/lib.ts'] };
    const code = { sha: 'c', paths: ['packages/core/src/x.ts', 'docs/y.md'] };
    const older = { sha: 'o', paths: ['apps/app/src/store.ts'] };
    expect(coveringHeads([docs, test, code, older], 'd')).toEqual(['d', 't', 'c']); // a review of c, t or d covers the push
    expect(coveringHeads([code, docs, older], 'c')).toEqual(['c']); // only a review of the head itself
    expect(coveringHeads([docs], 'd')).toEqual(['d']);
    expect(coveringHeads([], 'h')).toEqual(['h']); // no commits in the range: a review of its head (R-165)
    expect(remoteAheadProblem('abcdef0123')).toMatch(
      /^the remote has commits this machine doesn't \(abcdef0\): git pull first/,
    );
  });

  it('a should-fix fixed after the review, in a commit that changes no product code, is named so; a blocker still needs a new review', () => {
    expect(laterFixes('docs(adr): fix the line\n\nreview-fixed: F1\nreview-fixed: F3 — the comment')).toEqual(
      new Set(['F1', 'F3']),
    );
    expect(
      gate({ review: review([finding('F1', 'should-fix')]), laterMessages: 'docs: x\n\nreview-fixed: F1' }),
    ).toEqual([]);
    expect(gate({ review: review([finding('F1', 'should-fix')]), messages: 'review-fixed: F1' })[0]).toMatch(
      /F1 .* neither fixed nor deferred/,
    ); // only after the review counts
    expect(gate({ review: review([finding('F1', 'blocker')]), laterMessages: 'review-fixed: F1' })[0]).toMatch(
      /F1 is a blocker/,
    );
  });

  it('a deferral names a backlog entry that exists, or disagrees (ADR 134 decision 5)', () => {
    expect(deferralProblem('B-3: x', '**B-3** y')).toBeNull();
    expect(deferralProblem('Not a problem because the caller checks', '')).toBeNull();
    expect(deferralProblem('B-1 and B-2', '**B-1** a')).toBe("names B-2, which docs/backlog.md doesn't have");
    expect(deferralProblem('B-10: x', '**B-1** a')).toBe("names B-10, which docs/backlog.md doesn't have"); // B-1 is not B-10
    expect(deferralProblem('later, with R-15', '**B-1** a')).toMatch(/names no docs\/backlog.md entry/);
  });

  it('reads deferrals with an em dash, a hyphen or a colon, and needs a reason', () => {
    const d = deferrals(
      'x\n\nreview-deferred: F1 — a reason\nreview-deferred: F2 - another\nreview-deferred: F3: third\nreview-deferred: F4 —',
    );
    expect([...d.keys()]).toEqual(['F1', 'F2', 'F3']);
  });

  it('reads the ranges a push sends from what git gives the hook', () => {
    const z = '0'.repeat(40);
    const stdin = [
      'refs/heads/main aaa refs/heads/main bbb',
      `refs/heads/new ccc refs/heads/new ${z}`,
      `(delete) ${z} refs/heads/old ddd`,
      '',
    ].join('\n');
    expect(pushedRanges(stdin, () => 'base')).toEqual([
      { base: 'bbb', head: 'aaa' },
      { base: 'base', head: 'ccc' },
    ]);
  });

  it("checks the reviewer's result file", () => {
    expect(resultProblems(review([finding('F1', 'should-fix')]))).toEqual([]);
    expect(
      resultProblems({ head: HEAD, verdict: 'clean', summary: 's', findings: [finding('F1', 'blocker')] }),
    ).toEqual(['verdict is "clean" but there are blocker or should-fix findings']);
    expect(resultProblems({ verdict: 'ok', findings: [{ id: 'F1', severity: 'major' }] })).toEqual([
      'head must be the full commit id the reviewer read (`git rev-parse HEAD`)',
      'verdict must be "clean" or "findings"',
      'summary is missing',
      'findings[0]: severity must be one of blocker, should-fix, note',
      `findings[0]: kind must be one of ${KINDS.join(', ')}`,
      'findings[0]: finding is missing',
    ]);
  });
});

describe('the kinds of finding (found 2026-10-02: a "Guards" finding had no kind)', () => {
  it('one per checklist item, and the documented result format lists the same', () => {
    const doc = readFileSync(join(REPO_ROOT, 'docs/reviews/commit-review.md'), 'utf8');
    const items = doc
      .split('\n')
      .filter((l) => /^\d+\. \*\*/.test(l) && doc.indexOf(l) > doc.indexOf('## The reviewer'));
    expect(items).toHaveLength(KINDS.length);
    expect(/"kind": "([^"]+)"/.exec(doc)?.[1]?.split(' | ')).toEqual([...KINDS]);
  });

  it('a result is recorded only for the commit the reviewer read (ADR 070)', () => {
    expect(headProblem(HEAD, HEAD)).toBeNull();
    expect(headProblem(HEAD, 'b'.repeat(40))).toBe(
      'the reviewer read aaaaaaa, but HEAD is bbbbbbb: commit first, check `git log`, then review again.',
    );
    expect(resultProblems({ ...review([]), head: 'aaaaaaa' })).toEqual([
      'head must be the full commit id the reviewer read (`git rev-parse HEAD`)',
    ]); // a short id isn't enough
    // What review:record decides: a valid result for this head is recorded; another head, or a malformed result, isn't.
    expect(recordProblems(review([]), HEAD)).toEqual([]);
    expect(recordProblems(review([]), 'b'.repeat(40))).toEqual([headProblem(HEAD, 'b'.repeat(40))]);
    expect(recordProblems({ verdict: 'clean' }, HEAD)).toContain(
      'head must be the full commit id the reviewer read (`git rev-parse HEAD`)',
    );
  });
});
