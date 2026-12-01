// [UI-113] ADR 233: a database worker stuck after a long hide (WebKit's stall, ADR 224): the page shown again probes it,
// and with no answer in time and no write waiting, the app reloads, which ends every worker. Core decides, from the
// hide's length, the probe's answer and the writes waiting, and words the line written each time
// (ADR 233 decision 3); the app only wires the probe and the reload.
import { logDetail, type LogDetail } from './log-detail';
import { plural } from './plural';
import type { FailureKind } from '@cinnabar/storage/adapter';
import { evoluMeanwhile, seconds, SHOWN_ALWAYS_MS, wholeSeconds } from './wake-log';

/** ADR 233 decision 1: a showing after a hide this long or longer is checked. */
export const STUCK_HIDE_MS = 60_000;
/** ADR 233 decision 2: a probe unanswered this long after the showing reads as a stuck database. */
export const STUCK_WAIT_MS = 1_500;

/**
 * ADR 233 decision 1: whether the showing is checked: it came after a hide of `STUCK_HIDE_MS` or more (`hiddenMs`, the
 * page's life's; null for a showing with no hide behind it: a start, or a launch for a wake shown the first time).
 */
export const stuckChecked = (hiddenMs: number | null): hiddenMs is number =>
  hiddenMs !== null && hiddenMs >= STUCK_HIDE_MS;

/** ADR 233 decision 2: unanswered by `STUCK_WAIT_MS`, the app reloads only when no write is waiting, which a reload would lose. */
export const stuckReloads = (waiting: number): boolean => waiting === 0;

/** What the app knows at a checked showing, for `stuckWaiting`; times by the page's own clock. */
export interface StuckFacts {
  /** The writes the database hasn't confirmed. */
  unconfirmed: number;
  /** When the oldest job still waiting was queued, or null. */
  oldestQueued: number | null;
  /** The showing's mark: a job queued before it was queued before the page was shown. */
  mark: number;
  /** When the person last pressed or typed, or null. */
  lastInput: number | null;
  /** When the page was shown. */
  shownAt: number;
  /** Something open over the list (a form, a draft), which may hold text only in memory. */
  open: boolean;
  /** The page still shown. */
  shown: boolean;
}

/**
 * ADR 233 decision 2, made exact: what a reload now would lose, counted as writes waiting: those unconfirmed, a job
 * queued before the showing, input since it, something open, and the page hidden again.
 */
export const stuckWaiting = (f: StuckFacts): number =>
  f.unconfirmed +
  (f.oldestQueued !== null && f.oldestQueued < f.mark ? 1 : 0) +
  (f.lastInput !== null && f.lastInput >= f.shownAt ? 1 : 0) +
  (f.open ? 1 : 0) +
  (f.shown ? 0 : 1);

/** How a checked showing went, as its line says it. */
export type StuckOutcome =
  | { answeredMs: number }
  | { reloaded: true }
  | { calledOff: number }
  | { waiting: number; answeredMs: number }
  | { waiting: number; hiddenAgainMs: number }
  | { failed: FailureKind };

/**
 * [UI-113] ADR 233 decision 3: the line written at each checked showing: "Shown again after 351 s: the database
 * answered after 0.6 s", "…: the database didn't answer in 1.5 s; reloading", "…; 1 write waiting, so not reloaded: it
 * answered after 23.1 s" (or "it hadn't answered when the page was hidden again after 30.2 s"), or the probe's failure
 * by its kind; a reload called off when something came while its line was written.
 */
export function stuckDetail(hiddenMs: number, o: StuckOutcome, events?: readonly string[]): LogDetail {
  if (events) return logDetail(`${stuckDetail(hiddenMs, o)}${evoluMeanwhile(events)}`); // ADR 243 decision 5
  const head = `Shown again after ${wholeSeconds(hiddenMs)}: the database`;
  const late = `${head} didn’t answer in ${seconds(STUCK_WAIT_MS)}`;
  if ('failed' in o) return logDetail(`${head}’s probe failed: ${o.failed}`);
  if ('reloaded' in o) return logDetail(`${late}; reloading`); // written before the reload: the next start's line follows
  if ('calledOff' in o)
    return logDetail(`${late}; reloading called off: ${plural(o.calledOff, 'write', 'writes')} waiting by then`);
  if (!('waiting' in o)) return logDetail(`${head} answered after ${seconds(o.answeredMs)}`);
  const kept = `${late}; ${plural(o.waiting, 'write', 'writes')} waiting, so not reloaded`;
  return logDetail(
    'answeredMs' in o
      ? `${kept}: it answered after ${seconds(o.answeredMs)}`
      : `${kept}: it hadn’t answered when the page was hidden again after ${seconds(o.hiddenAgainMs)}`,
  );
}

/**
 * [UI-113] ADR 243 decision 5: a showing the stuck check doesn't measure (a hide shorter than `STUCK_HIDE_MS`), on the
 * Mac, where no trace runs: its probe is written in the check's words when it took `SHOWN_ALWAYS_MS` or more, or
 * failed. A start's first showing (no hide) isn't one.
 */
export const shortShowingWritten = (
  hiddenMs: number | null,
  o: { answeredMs: number } | { failed: unknown },
): boolean => hiddenMs !== null && !stuckChecked(hiddenMs) && ('failed' in o || o.answeredMs >= SHOWN_ALWAYS_MS);
