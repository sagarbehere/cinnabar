// [CMD-14] [CMD-21] Natural-language dates for the date pickers ("tmrw", "next fri", "oct 5").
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
  // [CMD-21] chrono reads "day after tomorrow" as just "tomorrow" unless it starts with "the".
  const input = t.replace(/^day (after tomorrow|before yesterday)\b/, 'the day $1');
  // [CMD-21] Next matching date, unless the input points back in time.
  const results = casual.parse(input, new Date(y, m - 1, d, 12, 0), { forwardDate: !PAST.test(input) });
  if (results.length !== 1) return undefined;
  const [r] = results as [(typeof results)[number]];
  // [CMD-21] All or nothing: every word chrono didn't read must be a filler word.
  const rest = `${input.slice(0, r.index)} ${input.slice(r.index + r.text.length)}`;
  if (rest.split(/[\s,.]+/).some((w) => w && !FILLER.has(w))) return undefined;
  return iso(r.start.date());
}

const PAST = /\b(last|ago|previous|past)\b/;
const FILLER = new Set(['on', 'by', 'at', 'due']);
