// [CMD-14] [CMD-21] Natural-language dates ("tmrw", "next fri", "oct 5"), for the date pickers and
// quick entry ([CMD-39]).
import { addDays, isIsoDate, startOfNextWeek, startOfWeek } from '@cinnabar/filter';
import { casual } from 'chrono-node';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/**
 * Parses what the user typed into a floating local date, relative to `today` (YYYY-MM-DD, the
 * device's local date) and the week-start setting ([DATA-27], 1 = Monday … 7 = Sunday). Returns
 * null to clear ("none", "clear", empty), undefined if not a date.
 */
export function parseDateInput(text: string, today: string, weekStart: number): string | null | undefined {
  const t = text.trim().toLowerCase();
  if (t === '' || t === 'none' || t === 'clear' || t === 'no date') return null;
  return readDate(t, today, weekStart)?.date;
}

/**
 * [CMD-39] A date phrase with no time in it, or undefined: "tomorrow" is a date, "tomorrow 5pm"
 * isn't (quick entry keeps the time as title text, [CMD-38]).
 */
export function parseDatePhrase(text: string, today: string, weekStart: number): string | undefined {
  const r = readDate(text.trim().toLowerCase(), today, weekStart);
  return r && !r.time ? r.date : undefined;
}

function readDate(t: string, today: string, weekStart: number): { date: string; time: boolean } | undefined {
  if (t === '') return undefined;
  if (isIsoDate(t as unknown)) return { date: t, time: false }; // as unknown: so a failed check doesn't narrow `t` to never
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
  return { date: weekDate(r.text, today, weekStart) ?? iso(r.start.date()), time: r.start.isCertain('hour') };
}

/** [CMD-21] "next week" and "last week" (a time may follow) start on the week start, as the filter's `next_week` does (ADR 072). */
function weekDate(read: string, today: string, weekStart: number): string | undefined {
  const which = /^(next|last) week\b/.exec(read)?.[1];
  if (!which) return undefined;
  return which === 'next' ? startOfNextWeek(today, weekStart) : addDays(startOfWeek(today, weekStart), -7);
}

const PAST = /\b(last|ago|previous|past)\b/;
const FILLER = new Set(['on', 'by', 'at', 'due']);
