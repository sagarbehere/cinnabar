// [CMD-14] Natural-language dates for the do-date picker ("tmrw", "next fri", "oct 5").
import { casual } from 'chrono-node';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Parses what the user typed into a floating local date, relative to `today` (YYYY-MM-DD, the
 * device's local date). Returns null to clear ("none", "clear", empty), undefined if not a date.
 */
export function parseDateInput(text: string, today: string): string | null | undefined {
  const t = text.trim().toLowerCase();
  if (t === '' || t === 'none' || t === 'clear' || t === 'no date') return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return t;
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  const parsed = casual.parseDate(t, new Date(y, m - 1, d, 12, 0), { forwardDate: true });
  return parsed ? iso(parsed) : undefined;
}
