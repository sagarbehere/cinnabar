/**
 * The commit-msg hook's review gate (ADR 046, decision 4): a commit that changes anything outside
 * docs/ needs a review recorded for exactly its staged diff, with every blocker fixed and every
 * should-fix finding fixed or deferred in the message (`review-deferred: F2 — reason`).
 * Usage (lefthook): tsx scripts/review/check.ts <message file>
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gateProblems } from './lib';
import { loadReview, merging, stagedHash, stagedPaths } from './store';

const repo = join(import.meta.dirname, '../..');
const messageFile = process.argv[2];
if (!messageFile) {
  console.error('usage: tsx scripts/review/check.ts <commit message file>');
  process.exit(1);
}

const problems = gateProblems({
  staged: stagedPaths(repo),
  message: readFileSync(messageFile, 'utf8'),
  review: loadReview(repo, stagedHash(repo)),
  merging: merging(repo),
});
for (const p of problems) console.error(`review: ${p}`);
if (problems.length) {
  console.error('review: commit refused (docs/reviews/commit-review.md). Never bypass this with --no-verify.');
  process.exit(1);
}
