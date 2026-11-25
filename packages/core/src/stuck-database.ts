// [UI-113] ADR 233: a database worker stuck after a long hide (WebKit's stall, ADR 224): the page shown again probes it,
// and with no answer in time and no write waiting, the app reloads, which ends every worker. Core decides, from the
// hide's length, the probe's answer and the writes waiting, and words the line written each time
// (ADR 233 decision 3); the app only wires the probe and the reload.
import { logDetail, type LogDetail } from './log-detail';
import { plural } from './plural';
import type { FailureKind } from '@cinnabar/storage/adapter';
import { seconds, secondsText } from './wake-log';

/** ADR 233 decision 1: a showing after a hide this long or longer is checked. */
export const STUCK_HIDE_MS = 60_000;
/** ADR 233 decision 2: a probe unanswered this long after the showing reads as a stuck database. */
export const STUCK_WAIT_MS = 1_500;

/**
 * ADR 233 decision 1: whether the showing is checked: the page was shown before and then hidden (never its first
 * showing: a start, or a launch for a wake), for `STUCK_HIDE_MS` or more.
 */
export const stuckChecked = (o: { shownBefore: boolean; hiddenMs: number | null }): boolean =>
  o.shownBefore && o.hiddenMs !== null && o.hiddenMs >= STUCK_HIDE_MS;

/** ADR 233 decision 2: unanswered by `STUCK_WAIT_MS`, the app reloads only when no write is waiting, which a reload would lose. */
export const stuckReloads = (waiting: number): boolean => waiting === 0;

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
 * answered after 0.6 s", "…: the database didn't answer in 1.5 s; reloaded", "…; 1 write waiting, so not reloaded: it
 * answered after 23.1 s" (or "it hadn't answered when the page was hidden again after 30.2 s"), or the probe's failure
 * by its kind; a reload called off when something came while its line was written.
 */
export function stuckDetail(hiddenMs: number, o: StuckOutcome): LogDetail {
  const head = `Shown again after ${secondsText(Math.round(hiddenMs / 1000))}: the database`;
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
