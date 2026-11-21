/** Numbers the test tooling reports (R-41: one definition each, in scripts/lib). */

/** The middle value; for an even count the lower of the two middle ones; 0 for none. */
export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] as number) : 0;
}

/** How far back the test report, flaky tests and the full run's checks look. */
export const REPORT_DAYS = 30;

/** A day in milliseconds. */
const DAY_MS = 86_400_000;

/** The ISO instant `days` before `now`. */
export const daysBefore = (now: Date, days: number = REPORT_DAYS): string =>
  new Date(now.getTime() - days * DAY_MS).toISOString();
