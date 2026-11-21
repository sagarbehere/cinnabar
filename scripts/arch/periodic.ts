/**
 * Reviews of the code as a whole: the architecture review at every phase exit (ADR 046), and a scoped one about
 * every 6 units of product code (ADR 170). Reports are `docs/reviews/YYYY-MM-DD-architecture-review.md` and
 * `docs/reviews/YYYY-MM-DD-scoped-review.md` (`-2`, `-3` for a later one the same day).
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { commitExists, commitPaths, commitsSince } from '../lib/git';
import { isCode } from '../lib/paths';

const REPORT = /^(\d{4}-\d{2}-\d{2})-architecture-review\.md$/;
/** Every review of the code as a whole: a phase exit's (`architecture`) or a scoped one (ADR 170), a later one the same day `-2`, `-3` (R-239). */
const ANY_REVIEW = /^(\d{4}-\d{2}-\d{2})-(architecture|scoped)-review(?:-(\d+))?\.md$/;
/** ADR 170 decision 1: a scoped review after about 6 units of product code, counted as commits. */
export const PRODUCT_COMMITS_PER_REVIEW = 6;
/** A commit that fixes a review's findings ("fix: review F1-F4 of …"): part of the unit it fixes, not a unit of its own. */
const REVIEW_FIX = /^\w+(\([^)]*\))?!?: review (\d+'s )?(notes? )?[FN]\d/; // every form in `git log`: "review F1-F4", "review note F1", "review notes N1–N3", "review 2's F1"

/** The date of the newest phase-exit review among these file names, or null (ADR 046: a phase exit needs one). */
export function lastReviewDate(fileNames: string[]): string | null {
  const dates = fileNames.map((f) => REPORT.exec(f)?.[1]).filter((d): d is string => d !== undefined);
  return dates.length ? (dates.sort().at(-1) ?? null) : null;
}

/** ADR 046: leaving a phase needs a review dated on or after the day the phase began. */
export function phaseExitProblem(phaseBegan: string, lastReview: string | null): string | null {
  if (lastReview !== null && lastReview >= phaseBegan) return null;
  return `phase exit needs an architecture review dated ${phaseBegan} or later (docs/reviews/prompt.md); the last is ${lastReview ?? 'none'}`;
}

/** The newest review report of either kind, by its file name (a scoped one after an exit's of the same day), or null. */
export function newestReview(fileNames: string[]): string | null {
  // By date, then an exit's before a scoped one, then a same-day sequence: `-2` after the first (R-239)
  const rank = (f: string) => {
    const m = ANY_REVIEW.exec(f) as RegExpExecArray;
    return `${m[1]}${m[2] === 'scoped' ? 1 : 0}${(m[3] ?? '1').padStart(3, '0')}`;
  };
  return (
    fileNames
      .filter((f) => ANY_REVIEW.test(f))
      .sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0))
      .at(-1) ?? null
  );
}

/** The commit a report's `Reviewed up to:` line names (ADR 170), or null. */
export const reviewedUpTo = (report: string): string | null =>
  /^Reviewed up to: `?([0-9a-f]{7,40})`?/m.exec(report)?.[1] ?? null;

/** The findings a report names (`#### R-477 …`): a commit whose subject names one fixes that report (ADR 170, amended 2026-11-15). */
export const reportFindings = (report: string): Set<string> =>
  new Set([...report.matchAll(/^#### (R-\d+)\b/gm)].map((m) => m[1] as string));

/** Whether a commit's subject names one of these findings ("refactor: R-483, R-484: …"), as a word: R-48 isn't R-483. */
const fixesFinding = (subject: string, findings: ReadonlySet<string>): boolean =>
  [...subject.matchAll(/\bR-\d+\b/g)].some((m) => findings.has(m[0]));

/**
 * How many of these commits count toward the next scoped review: they change product code, and fix neither a commit
 * review's findings nor the last report's own (`findings`: its fix-up was reviewed commit by commit, the owner, 2026-11-15).
 */
export const productCommits = (
  commits: readonly { subject: string; paths: readonly string[] }[],
  findings: ReadonlySet<string> = new Set(),
): number =>
  commits.filter((c) => !REVIEW_FIX.test(c.subject) && !fixesFinding(c.subject, findings) && c.paths.some(isCode))
    .length;

/** The scoped review as both reports see it (ADR 170): `reminder` when one is due, and `line` for `npm run test:report`; ADR 186's sweep is due with it. */
export function scopedReviewState(
  last: { file: string; upTo: string | null } | null,
  since: number | null,
): { reminder: string | null; line: string } {
  if (last === null)
    return {
      reminder: 'no review of the code as a whole on record: run docs/reviews/prompt.md (ADR 046).',
      line: 'no review on record',
    };
  if (last.upTo === null || since === null) {
    const why =
      last.upTo === null ? 'names no `Reviewed up to:` commit' : `names \`${last.upTo}\`, which isn't in this history`;
    return {
      reminder: `docs/reviews/${last.file} ${why}: add it, so the next scoped review knows where to start (ADR 170).`,
      line: `the last review ${why}`,
    };
  }
  const line = `${since} product commit(s) since docs/reviews/${last.file} (up to ${last.upTo}); a scoped review is due at ${PRODUCT_COMMITS_PER_REVIEW} (ADR 170), and \`npm run perf:sweep\` with it (ADR 186)`;
  return {
    reminder:
      since >= PRODUCT_COMMITS_PER_REVIEW
        ? `a scoped review is due: ${line}. After this full run, \`npm run perf:sweep\` alone, then docs/reviews/prompt.md's "Scoped review".`
        : null,
    line,
  };
}

/** `scopedReviewState` for the repo at `repo`: its newest report, and the product commits since the commit it names. */
export function scopedReview(repo: string): { reminder: string | null; line: string } {
  const file = newestReview(readdirSync(join(repo, 'docs/reviews')));
  if (file === null) return scopedReviewState(null, null);
  const report = readFileSync(join(repo, 'docs/reviews', file), 'utf8');
  const upTo = reviewedUpTo(report);
  const commits =
    upTo !== null && commitExists(upTo, repo)
      ? commitsSince(upTo, repo).map((c) => ({
          subject: c.subject,
          paths: commitPaths(c.sha, repo).map((p) => p.path),
        }))
      : null;
  const since = commits === null ? null : productCommits(commits, reportFindings(report));
  return scopedReviewState({ file, upTo }, since);
}
