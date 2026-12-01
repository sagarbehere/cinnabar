// [UI-113] ADR 243 decision 2: the one writer of the diagnostic log's lines that can repeat (errors, repairs), made with
// the log where the page starts (`main.ts`): each line goes through core's repeat rule, and a count still held is
// written when the page is hidden. A held count whose write fails is held again.
import { heldDetail, repeatHold, type Flushed, type LogDetail, type WakeStep } from '@cinnabar/core';

/** A line that can repeat, as the held writer takes it: its step and detail. */
interface HeldLine {
  step: WakeStep;
  detail: LogDetail;
}

export interface HeldLog {
  /** Writes `line` unless the same one (by `key`) came lately: then it is counted, for a later line. */
  write: (key: string, line: HeldLine) => void;
  /** Writes every count still held (the page is being hidden). */
  flush: () => void;
}

/**
 * [UI-113] The page's held writer over `log`, judged by `now` (the device's clock, as the log's own times are). A failed
 * write goes to `reportLogFailure`: the console alone, as an error writing the log can't write to it.
 */
export function heldLog(
  log: { log: (step: WakeStep, detail: LogDetail) => Promise<void> }, // `DiagnosticLog`'s, named apart: `errors.ts` reads this module
  now: () => number,
  failed: (e: unknown) => void,
): HeldLog {
  const hold = repeatHold<HeldLine>();
  const flushOne = (f: Flushed<HeldLine>): void => {
    log.log(f.line.step, heldDetail(f.line.detail, f.held, true)).catch((e: unknown) => {
      hold.giveBack(f);
      failed(e);
    });
  };
  return {
    write(key, line) {
      const verdict = hold.see(key, line, now());
      if (!verdict.write) return;
      const detail = verdict.held ? heldDetail(line.detail, verdict.held, false) : line.detail;
      void log.log(line.step, detail).catch((e: unknown) => {
        if (verdict.held) hold.giveBack({ key, line, held: verdict.held });
        failed(e);
      });
    },
    flush() {
      for (const f of hold.flush()) flushOne(f);
    },
  };
}
