/**
 * The periodic architecture review (ADR 046, decision 5): at every phase exit, and every 7 days of
 * active work. Reports are `docs/reviews/YYYY-MM-DD-architecture-review.md`.
 */
import { readdirSync } from 'node:fs';
import { join } from 'node:path';

const REVIEW_EVERY_DAYS = 7;
const REPORT = /^(\d{4}-\d{2}-\d{2})-architecture-review\.md$/;

/** The date of the newest report among these file names, or null. */
export function lastReviewDate(fileNames: string[]): string | null {
  const dates = fileNames.map((f) => REPORT.exec(f)?.[1]).filter((d): d is string => d !== undefined);
  return dates.length ? dates.sort().at(-1) ?? null : null;
}

/** Whole days from one ISO date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}

/** A reminder when the last review is older than the interval (or there is none); null otherwise. */
export function reviewReminder(last: string | null, today: string): string | null {
  if (last === null) return 'no architecture review on record: run docs/reviews/prompt.md (ADR 046).';
  const age = daysBetween(last, today);
  if (age < REVIEW_EVERY_DAYS) return null;
  return `the last architecture review was ${age} days ago (${last}): run docs/reviews/prompt.md (ADR 046, every ${REVIEW_EVERY_DAYS} days).`;
}

/** ADR 046: leaving a phase needs a review dated on or after the day the phase began. */
export function phaseExitProblem(phaseBegan: string, lastReview: string | null): string | null {
  if (lastReview !== null && lastReview >= phaseBegan) return null;
  return `phase exit needs an architecture review dated ${phaseBegan} or later (docs/reviews/prompt.md); the last is ${lastReview ?? 'none'}`;
}

export function reportNames(repo: string): string[] {
  return readdirSync(join(repo, 'docs/reviews'));
}
