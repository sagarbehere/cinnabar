/**
 * The periodic architecture review (ADR 046, decision 5): at every phase exit, and every 7 days of
 * active work. Reports are `docs/reviews/YYYY-MM-DD-architecture-review.md`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DAY_MS } from '../lib/stats';

const REVIEW_EVERY_DAYS = 7;
const REPORT = /^(\d{4}-\d{2}-\d{2})-architecture-review\.md$/;

/** The date of the newest report among these file names, or null. */
export function lastReviewDate(fileNames: string[]): string | null {
  const dates = fileNames.map((f) => REPORT.exec(f)?.[1]).filter((d): d is string => d !== undefined);
  return dates.length ? dates.sort().at(-1) ?? null : null;
}

/** Whole days from one ISO date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

/**
 * [ADR 065] How many findings a review report still has open: its `#### R-nn` headings whose
 * **Status:** line doesn't start with "done" (or that have none).
 */
export function openFindings(report: string): number {
  const sections = report.split(/^#### R-\d+/m).slice(1);
  return sections.filter((s) => !/^- \*\*Status:\*\* done\b/m.test(s)).length;
}

/**
 * A reminder when the last review is older than the interval (or there is none); null otherwise, and
 * null while the last review still has open findings (`open`): the next one waits until they are done (ADR 065).
 */
export function reviewReminder(last: string | null, today: string, open: number): string | null {
  if (last === null) return 'no architecture review on record: run docs/reviews/prompt.md (ADR 046).';
  if (open > 0) return null;
  const age = daysBetween(last, today);
  if (age < REVIEW_EVERY_DAYS) return null;
  return `the last architecture review was ${age} days ago (${last}): run docs/reviews/prompt.md (ADR 046, every ${REVIEW_EVERY_DAYS} days).`;
}

/** ADR 046: leaving a phase needs a review dated on or after the day the phase began. */
export function phaseExitProblem(phaseBegan: string, lastReview: string | null): string | null {
  if (lastReview !== null && lastReview >= phaseBegan) return null;
  return `phase exit needs an architecture review dated ${phaseBegan} or later (docs/reviews/prompt.md); the last is ${lastReview ?? 'none'}`;
}

/**
 * The periodic review as both reports see it (ADR 065): `reminder` when one is due, and `line` for
 * `npm run test:report`, which also says why none is (not due yet, or paused by open findings).
 */
export function periodicReview(repo: string, today: string): { reminder: string | null; line: string } {
  const last = lastReviewDate(reportNames(repo));
  const report = lastReport(repo);
  const open = report === null ? 0 : openFindings(report);
  const reminder = reviewReminder(last, today, open);
  if (reminder !== null) return { reminder, line: reminder };
  return { reminder, line: open > 0 ? `paused while the ${last} review has open findings: ${open} (ADR 065)` : `last on ${last}, not due yet` };
}

/** The text of the newest review report, if there is one. */
export function lastReport(repo: string): string | null {
  const last = lastReviewDate(reportNames(repo));
  return last ? readFileSync(join(repo, 'docs/reviews', `${last}-architecture-review.md`), 'utf8') : null;
}

function reportNames(repo: string): string[] {
  return readdirSync(join(repo, 'docs/reviews'));
}
