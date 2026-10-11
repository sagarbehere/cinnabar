/**
 * npm run review:record -- <result.json>
 *
 * Stores a reviewer's result (docs/reviews/commit-review.md) for exactly the unpushed work: the diff
 * from where the remote is to HEAD (ADR 047). The pre-push hook (scripts/review/check.ts) then lets the
 * push go ahead. Commit everything before reviewing: uncommitted changes aren't part of what is pushed.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, gitLines } from '../lib/git';
import { headProblem, resultProblems, type ReviewResult } from './lib';
import { logReview, pushBase, rangeHash, rangePaths, rangeSize, saveReview } from './store';

const repo = join(import.meta.dirname, '../..');

function main(): number {
  const file = process.argv[2];
  if (!file) {
    console.error('usage: npm run review:record -- <result.json>');
    return 1;
  }
  const range = { base: pushBase(repo), head: git(['rev-parse', 'HEAD'], { cwd: repo }) };
  if (rangePaths(repo, range).length === 0) {
    console.error('review:record: nothing to push. Commit the reviewed work first.');
    return 1;
  }
  if (gitLines(['status', '--porcelain', '--untracked-files=no'], { cwd: repo }).length) {
    console.warn('review:record: there are uncommitted changes; they are not part of this review.');
  }
  const result = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  const problems = resultProblems(result);
  for (const p of problems) console.error(`review:record: ${p}`);
  if (problems.length) return 1;
  const r = result as ReviewResult;
  const wrongHead = headProblem(r.head, range.head);
  if (wrongHead) {
    console.error(`review:record: ${wrongHead}`);
    return 1;
  }
  const saved = saveReview(repo, rangeHash(repo, range), r);
  const blocking = r.findings.filter((f) => f.severity !== 'note').length;
  logReview({ at: new Date().toISOString(), ...range, lines: rangeSize(repo, range), verdict: r.verdict, findings: r.findings.length, blocking });
  console.log(`review:record: ${r.verdict}, ${r.findings.length} finding(s), ${blocking} to fix or defer. Saved for the unpushed work ${range.base.slice(0, 7)}..${range.head.slice(0, 7)} (${saved}).`);
  return 0;
}

process.exit(main());
