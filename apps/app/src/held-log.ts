// [UI-113] ADR 243 decision 2: the one writer of the diagnostic log's lines that can repeat (errors, repairs, sync's),
// made with the log where the page starts (`main.ts`): each line goes through core's repeat rule, and a count still held
// is written when the page is hidden. A held count whose write fails is held again.
import { repeatHold, withHeldCount, type Flushed, type HeldLine, type LogLine } from '@cinnabar/core';

export interface HeldLog {
  /** Writes `line` unless the same one (by its `key`) came lately: then it is counted, for a later line. */
  write: (line: HeldLine) => void;
  /** Writes every count still held (the page is being hidden). */
  flush: () => void;
}

/**
 * [UI-113] The page's held writer over `log`, judged by `now` (the device's clock, as the log's own times are). A failed
 * write goes to `reportLogFailure`: the console alone, as an error writing the log can't write to it.
 */
export function heldLog(
  log: { log: (line: LogLine) => Promise<void> }, // `DiagnosticLog`'s, named apart: `errors.ts` reads this module
  now: () => number,
  failed: (e: unknown) => void,
): HeldLog {
  // arch-exception(log-detail-brand): the type argument names what the hold keeps (core's own held lines); no line is made here
  const hold = repeatHold<HeldLine>();
  const flushOne = (f: Flushed<HeldLine>): void => {
    log.log(withHeldCount(f.line, f.held, true)).catch((e: unknown) => {
      hold.giveBack(f);
      failed(e);
    });
  };
  return {
    write(line) {
      const verdict = hold.see(line.key, line, now());
      if (!verdict.write) return;
      void log.log(verdict.held ? withHeldCount(line, verdict.held, false) : line).catch((e: unknown) => {
        if (verdict.held) hold.giveBack({ key: line.key, line, held: verdict.held });
        failed(e);
      });
    },
    flush() {
      for (const f of hold.flush()) flushOne(f);
    },
  };
}
