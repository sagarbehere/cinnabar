// [UI-113] ADR 243 decision 2: a line that can repeat (an error, a repair) can't flood the diagnostic log. The first of
// it is written; the same again (by its key) is held back for a minute, then, while it keeps coming, ten minutes, then
// an hour, and back to a minute after an hour without it. Judged by the clock each time one comes or the page is hidden,
// never by a timer, which iOS can freeze with the page. And how a held count is kept in a line, and worded.
import { logDetail, logLine, type LogDetail, type LogLine } from './log-detail';
import type { WakeStep } from './wake-steps';

/**
 * [UI-113] ADR 243 decision 2: the steps whose lines can repeat, so may end with a count held back (`heldDetail`): the
 * log's reader looks for a count on these alone, and the held writer takes only their lines (`HeldLine`), so the two
 * can't drift.
 */
export const HELD_STEPS = ['error', 'repaired', 'connection'] as const satisfies readonly WakeStep[];
export type HeldStep = (typeof HELD_STEPS)[number];

/** A line that can repeat (an error, a repair, sync's), made by core, and the key the repeat rule holds it by. */
export type HeldLine = LogLine & { readonly step: HeldStep; readonly detail: LogDetail; readonly key: string };

/** The one way core makes a held line. */
export const heldLine = (step: HeldStep, key: string, detail: LogDetail): HeldLine =>
  Object.assign(logLine(step, detail), { key }) as HeldLine;

/** The holds, in order: a minute, ten minutes, an hour; the last repeats while the line keeps coming. */
export const HOLD_STEPS_MS = [60_000, 600_000, 3_600_000] as const;

/** A key this long without its line starts again at the first hold. */
export const HOLD_RESET_MS = 3_600_000;

/** How many of a line were held back, and when the first of them came (the device's clock). */
export interface Held {
  count: number;
  since: number;
}

/** What to do with a line that came: write it (with what was held before it, if any), or hold it back. */
export type HoldVerdict<L> = { write: true; held: Held | null } | { write: false; line: L };

interface KeyState<L> {
  /** The hold that applies now (an index into `HOLD_STEPS_MS`). */
  step: number;
  /** Until when the line is held back. */
  until: number;
  /** When it last came, written or held. */
  last: number;
  held: Held | null;
  /** The last line held, to write with its count when the page is hidden. */
  line: L;
}

/** A held count to write now: its key, its line and the count. */
export interface Flushed<L> {
  key: string;
  line: L;
  held: Held;
}

/**
 * [UI-113] ADR 243 decision 2: the one rule for every line that can repeat, over keys the caller names ("error",
 * where, kind). `see` says whether a line that came now is written; `flush` hands over every count still held (the
 * page is being hidden), and `giveBack` returns one whose write failed, so it is written later.
 */
export function repeatHold<L>() {
  const keys = new Map<string, KeyState<L>>();
  return {
    see(key: string, line: L, now: number): HoldVerdict<L> {
      const s = keys.get(key);
      if (!s || now - s.last >= HOLD_RESET_MS) {
        keys.set(key, { step: 0, until: now + HOLD_STEPS_MS[0], last: now, held: null, line });
        return { write: true, held: s?.held ?? null }; // a count no hide wrote (a page shown for hours) comes with it
      }
      s.last = now;
      s.line = line;
      if (now < s.until) {
        s.held = s.held ? { count: s.held.count + 1, since: s.held.since } : { count: 1, since: now };
        return { write: false, line };
      }
      const held = s.held;
      s.step = Math.min(s.step + 1, HOLD_STEPS_MS.length - 1);
      s.until = now + HOLD_STEPS_MS[s.step]!;
      s.held = null;
      return { write: true, held };
    },
    /** Every count still held, each taken out of its key (the hold itself goes on). */
    flush(): Flushed<L>[] {
      const out: Flushed<L>[] = [];
      for (const [key, s] of keys) {
        if (!s.held) continue;
        out.push({ key, line: s.line, held: s.held });
        s.held = null;
      }
      return out;
    },
    /** A flushed count whose write failed, held again (with any that came meanwhile). */
    giveBack(f: Flushed<L>): void {
      const s = keys.get(f.key);
      if (!s) return;
      s.held = s.held ? { count: s.held.count + f.held.count, since: Math.min(s.held.since, f.held.since) } : f.held;
    },
  };
}

/** How a held count is kept at the end of a line's detail: after it was written again, or alone at a hide. */
const HELD_SEPARATOR = '\t';
const AFTER = 'more';
const ALONE = 'times';

/**
 * [UI-113] ADR 243 decision 2: a line that can repeat with the count held back before it: written again (`alone`
 * false: "…; 12 more since 10:41"), or the count alone as the page is hidden (`alone`: "…: held back 12 times since
 * 10:41"). The time is the device's clock, worded as the log's lines are when read (`heldWords`).
 */
export const heldDetail = (line: LogDetail, held: Held, alone: boolean): LogDetail =>
  logDetail([line, alone ? ALONE : AFTER, held.count, held.since].join(HELD_SEPARATOR));

/** A held line written with its count held back (`heldDetail`), under its own step. */
export const withHeldCount = (line: HeldLine, held: Held, alone: boolean): LogLine =>
  logLine(line.step, heldDetail(line.detail, held, alone));

/**
 * A detail's line and its held count's words, apart: "; 12 more since 10:41" after a line written again, ": held back 12
 * times since 10:41" for a count written alone; a detail without one is its line, with none.
 */
export function heldWords(detail: string, timeOf: (at: number) => string): { line: string; held: string } {
  const [line = '', how, count, since] = detail.split(HELD_SEPARATOR);
  const at = Number(since);
  if ((how !== AFTER && how !== ALONE) || !Number.isFinite(at)) return { line: detail, held: '' };
  const held = how === AFTER ? `; ${count} more since ${timeOf(at)}` : `: held back ${count} times since ${timeOf(at)}`;
  return { line, held };
}
