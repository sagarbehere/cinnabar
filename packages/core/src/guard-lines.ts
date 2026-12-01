// [UI-113] [CMD-33] ADR 242's amendment, decision 4: the click guard's lines in the diagnostic log while it only watches:
// each click it would have ignored, and each move whose rows were painted after its cap. Worded here, kept as written.
import { logDetail, type LogDetail } from './log-detail';
import { seconds } from './wake-log';

/** What a guarded input was: the list's checkbox, the phone's swipe, a click selecting a row, or one opening a task. */
export type GuardInput = 'checkbox' | 'swipe' | 'select' | 'open';

/**
 * What moved the rows, never the person: the ticked tasks' 2 seconds ending (the run's), a countdown's, another device's
 * change, the minute's or the day's turn.
 */
export type GuardCause = 'run' | 'countdown' | 'elsewhere' | 'clock';

const INPUT_WORDS: Record<GuardInput, string> = {
  checkbox: 'a checkbox',
  swipe: 'a swipe',
  select: 'a click selecting a row',
  open: 'a double-click or tap opening a task',
};

const CAUSE_WORDS: Record<GuardCause, string> = {
  run: 'the ticked tasks leaving',
  countdown: 'a countdown’s end',
  elsewhere: 'another device’s change',
  clock: 'the minute’s or the day’s turn',
};

/** [UI-113] A click the watching guard would have ignored, `afterMs` after the move, as it goes through. */
export const guardedDetail = (c: { input: GuardInput; afterMs: number; cause: GuardCause }): LogDetail =>
  logDetail(
    `Click guard (watching): ${INPUT_WORDS[c.input]} ${seconds(c.afterMs)} after the rows moved (${CAUSE_WORDS[c.cause]}); it went through`,
  );

/** [UI-113] A move whose rows were first painted `afterMs` after it, past the guard's cap (`capMs`). */
export const latePaintDetail = (c: { afterMs: number; capMs: number; cause: GuardCause }): LogDetail =>
  logDetail(
    `Click guard: the rows moved by ${CAUSE_WORDS[c.cause]} were painted ${seconds(c.afterMs)} after the move, after the guard’s ${seconds(c.capMs)}`,
  );
