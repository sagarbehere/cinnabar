/**
 * The pre-push hook's review gate (ADR 046 decision 4, ADR 047): a push whose range changes product
 * code needs a review recorded for exactly that range's diff, with every blocker fixed and every
 * should-fix finding fixed or deferred in a commit message of the range (`review-deferred: F2 — reason`).
 * git gives the hook one line per ref on stdin: <local ref> <local sha> <remote ref> <remote sha>.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gateProblems, pushedRanges } from './lib';
import { loadReview, pushBase, rangeHash, rangeMessages, rangePaths } from './store';

const repo = join(import.meta.dirname, '../..');
function main(): number {
  const problems = pushedRanges(readFileSync(0, 'utf8'), () => pushBase(repo)).flatMap((range) => {
    return gateProblems({ paths: rangePaths(repo, range), messages: rangeMessages(repo, range), review: loadReview(repo, rangeHash(repo, range)) });
  });
  for (const p of problems) console.error(`review: ${p}`);
  if (problems.length) console.error('review: push refused (docs/reviews/commit-review.md). Never bypass this with --no-verify.');
  return problems.length ? 1 : 0;
}

process.exit(main());
