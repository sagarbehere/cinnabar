// [CMD-14] [CMD-21] Natural-language dates ("tmrw", "next fri", "oct 5"), for the date pickers and
// quick entry ([CMD-39]).
import { casual } from 'chrono-node';

/**
 * [CMD-39] [PROP-20] A duration in minutes: `15m`, `1h30m`, `90`, "1 hour", "30 minutes", "1 hour 30 minutes".
 * The one reader for every place a duration is typed.
 */
export function parseDuration(text: string): number | undefined {
  const m = /^(?:(\d+)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes)?)?$/.exec(text.trim().toLowerCase());
  return m && (m[1] || m[2]) ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : undefined;
}

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Parses what the user typed into a floating local date, relative to `today` (YYYY-MM-DD, the
 * device's local date). Returns null to clear ("none", "clear", empty), undefined if not a date.
 */
export function parseDateInput(text: string, today: string): string | null | undefined {
  const t = text.trim().toLowerCase();
  if (t === '' || t === 'none' || t === 'clear' || t === 'no date') return null;
  return readDate(t, today)?.date;
}

/**
 * [CMD-39] A date phrase with no time in it, or undefined: "tomorrow" is a date, "tomorrow 5pm"
 * isn't (quick entry keeps the time as title text, [CMD-38]).
 */
export function parseDatePhrase(text: string, today: string): string | undefined {
  const r = readDate(text.trim().toLowerCase(), today);
  return r && !r.time ? r.date : undefined;
}

function readDate(t: string, today: string): { date: string; time: boolean } | undefined {
  if (t === '') return undefined;
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) return { date: t, time: false };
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
  return { date: iso(r.start.date()), time: r.start.isCertain('hour') };
}

const PAST = /\b(last|ago|previous|past)\b/;
const FILLER = new Set(['on', 'by', 'at', 'due']);
