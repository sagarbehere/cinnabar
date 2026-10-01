/**
 * npm run review:record -- <result.json>
 *
 * Stores a reviewer's result (docs/reviews/commit-review.md) for exactly the staged diff, so the
 * commit-msg hook (scripts/review/check.ts) lets the commit go ahead.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resultProblems, type ReviewResult } from './lib';
import { saveReview, stagedHash, stagedPaths } from './store';

const repo = join(import.meta.dirname, '../..');
const file = process.argv[2];

function main(): number {
  if (!file) {
    console.error('usage: npm run review:record -- <result.json>');
    return 1;
  }
  if (stagedPaths(repo).length === 0) {
    console.error('review:record: nothing is staged. Stage the change that was reviewed first.');
    return 1;
  }
  const result = JSON.parse(readFileSync(file, 'utf8')) as unknown;
  const problems = resultProblems(result);
  if (problems.length) {
    for (const p of problems) console.error(`review:record: ${p}`);
    return 1;
  }
  const r = result as ReviewResult;
  const saved = saveReview(repo, stagedHash(repo), r);
  const open = r.findings.filter((f) => f.severity !== 'note');
  console.log(`review:record: ${r.verdict}, ${r.findings.length} finding(s), ${open.length} to fix or defer. Saved for the staged diff (${saved}).`);
  return 0;
}

process.exit(main());
