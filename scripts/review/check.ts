/**
 * The pre-push hook's review gate (ADR 046 decision 4, ADR 047): a push whose range changes product
 * code needs a review recorded for exactly that range's diff, or for a commit in it after which no commit changes
 * product code (docs/process.md), with every blocker fixed and every
 * should-fix finding fixed or deferred to docs/backlog.md in a commit message of the range (`review-deferred: F2 — B-nn: reason`, ADR 134).
 * git gives the hook one line per ref on stdin: <local ref> <local sha> <remote ref> <remote sha>.
 */
import { readFileSync } from 'node:fs';
import { coveringHeads, gateProblems, pushedRanges, remoteAheadProblem } from './lib';
import { commitPaths, fileAt, git } from '../lib/git';
import { loadReview, pushBase, rangeHash, rangeMessages, rangePaths, type Range } from './store';
import { REPO_ROOT as repo } from '../lib/paths';

/** The review recorded for this range, or for a commit in it after which nothing changes product code (`coveringHeads`). */
function coveringReview(range: Range) {
  const shas = git(['rev-list', `${range.base}..${range.head}`], { cwd: repo })
    .split('\n')
    .filter(Boolean);
  const commits = shas.map((sha) => ({ sha, paths: commitPaths(sha, repo).map((c) => c.path) }));
  for (const head of coveringHeads(commits, range.head)) {
    const review = loadReview(repo, rangeHash(repo, { base: range.base, head }));
    if (review)
      return {
        review,
        laterMessages: head === range.head ? '' : rangeMessages(repo, { base: head, head: range.head }),
      };
  }
  return { review: null };
}

function main(): number {
  const problems = pushedRanges(readFileSync(0, 'utf8'), () => pushBase(repo)).flatMap((pushed) => {
    const base = git(['merge-base', pushed.base, pushed.head], { cwd: repo, allowFail: true });
    if (base === null) return [remoteAheadProblem(pushed.base)];
    const range = { base, head: pushed.head };
    const found = coveringReview(range);
    return gateProblems({
      paths: rangePaths(repo, range),
      messages: rangeMessages(repo, range),
      ...found,
      backlog: fileAt(range.head, 'docs/backlog.md', repo) ?? '', // R-223: a git failure throws
    });
  });
  for (const p of problems) console.error(`review: ${p}`);
  if (problems.length)
    console.error('review: push refused (docs/reviews/commit-review.md). Never bypass this with --no-verify.');
  return problems.length ? 1 : 0;
}

process.exit(main());
