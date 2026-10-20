/** Numbers the test tooling reports (R-41: one definition each, in scripts/lib). */

/** The middle value; for an even count the lower of the two middle ones; 0 for none. */
export function median(xs: readonly number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s[Math.floor((s.length - 1) / 2)] as number) : 0;
}

/** How far back the test report, flaky tests and the full run's checks look. */
export const REPORT_DAYS = 30;

/** A day in milliseconds. */
export const DAY_MS = 86_400_000;

/** The ISO instant `days` before `now`. */
export const daysBefore = (now: Date, days: number = REPORT_DAYS): string => new Date(now.getTime() - days * DAY_MS).toISOString();

/** [ADR 051] `npm run bench` names a measure more than this share slower than its baseline. */
const BENCH_SLOWER = 0.2;

/** The measures more than `BENCH_SLOWER` slower than their baseline, with how much (R-90: out of bench.ts). */
export function slowerThanBaseline<K extends string>(base: Readonly<Record<K, number>>, now: Readonly<Record<K, number>>, keys: readonly K[]): { key: K; change: number }[] {
  return keys.map((key) => ({ key, change: (now[key] - base[key]) / base[key] })).filter((x) => x.change > BENCH_SLOWER);
}
