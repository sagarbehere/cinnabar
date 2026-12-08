// ADR 250 decisions 8, 9 and 10 (Amendment 2 point 1): how long, and how much, the agent keeps of its own local rows:
// a step for its undo list, a step's count toward the ceiling, a write call's answer for its retry.
import type { SqlValue } from '@cinnabar/storage/adapter';
import { DAY_MS, isInstant, msBetween } from '../clock';

/** [AGENT-25] A token keeps up to this many steps, and as many answers ([AGENT-26]). */
export const STEPS_KEPT = 2500;
/** [AGENT-25] A token keeps steps up to this many bytes of their bodies, and of answers ([AGENT-26]): decision 9's 100 MB. */
export const BYTES_KEPT = 100_000_000;

/** A text's size as storage measures it (`length(CAST(… AS BLOB))`): its UTF-8 bytes. */
export const bytesOf = (text: string): number => new TextEncoder().encode(text).length;

/**
 * [AGENT-25] [AGENT-26] Decision 9 (Amendment 2 point 1): the kept rows past the limits once `adding` joins them, by id.
 * `rows` are a token's kept rows newest first (each kind its own order); `adding`, the newest, counts first and is never
 * past them: past `STEPS_KEPT` rows in all, or `BYTES_KEPT` bytes, every older row goes.
 */
export function pastLimits(rows: readonly { id: string; bytes: number | null }[], adding: string): string[] {
  let count = 1;
  let bytes = bytesOf(adding);
  const past = rows.findIndex((r) => ++count > STEPS_KEPT || (bytes += r.bytes ?? 0) > BYTES_KEPT);
  return past < 0 ? [] : rows.slice(past).map((r) => r.id);
}

/**
 * [AGENT-25] [AGENT-30] An agent row's age at `now` (negative ahead of the clock), or null when it is past keeping: its
 * time can't be read, it is older than a day, or it is more than a day ahead of the clock (written while the clock was
 * far ahead, then set right: kept, it would count for as long as the clock had been wrong).
 */
export function keptAge(at: SqlValue, now: string): number | null {
  if (!isInstant(at)) return null;
  const age = msBetween(at, now);
  return Math.abs(age) > DAY_MS ? null : age;
}
