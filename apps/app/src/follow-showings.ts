// [UI-113] The page shown again on this device: the one place the showing's probe, the trace (ADR 224), the stuck check
// (ADR 233) and the Mac's short showings (ADR 243 decision 5) are wired together, so each showing sends one probe
// whoever reads it.
import { shortShowingWritten, stuckChecked, stuckDetail } from '@cinnabar/core';
import { failureKind } from '@cinnabar/storage/failure-words';
import { evoluEventsSince, isDetailedTiming } from '@cinnabar/storage/evolu/web';
import { timerNow } from '@cinnabar/ui/logic';
import { consoleOnly, reportLogFailure } from './errors';
import type { Host } from './host';
import type { PageLife } from './page-life';
import { deviceResumeProbe } from './resume-probe';
import { probedShowings, type ProbedShowing } from './showing-probe';
import { deviceStuckReload, type StuckReloadDeps } from './stuck-reload';
import type { DiagnosticLog, WakeShell } from './tauri-wakes';

/**
 * [UI-113] The page shown again on this device: one probe a showing, read by the trace (ADR 224, where there is a log)
 * and the stuck check (ADR 233, in a native app's one window), each registered here and nowhere else.
 */
export function followShowings(
  opened: { ping: () => Promise<number>; unconfirmedWrites: () => number },
  o: {
    host: Pick<Host, 'oneWindow'>;
    /** The page's one wake shell (iOS's; a dev build's kept in memory), or none: the trace's, with its device state. */
    wakes: WakeShell | null;
    /** [UI-113] The diagnostic log, where one is kept (iOS, the Mac): the stuck check's line, and the Mac's short showings'. */
    log: DiagnosticLog | null;
    guards: StuckReloadDeps['guards'];
    lastInput: StuckReloadDeps['lastInput'];
    life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden'>;
    reload: () => void;
  },
): void {
  const onShowing = probedShowings(o.life, opened.ping, timerNow);
  const trace = deviceResumeProbe(opened, o.wakes, o.life);
  if (trace) onShowing(trace);
  else if (o.log)
    shortShowings(onShowing, o.log, o.life, {
      now: timerNow,
      eventsSince: evoluEventsSince,
      detailed: isDetailedTiming,
    });
  deviceStuckReload(opened, { ...o, onShowing });
}

/** What a short showing's line reads: the clock, and Evolu's events while *Detailed timing* is on. */
export interface ShortShowingDeps {
  now: () => number;
  eventsSince: (at: number) => readonly { name: string }[];
  detailed: () => boolean;
}

/**
 * [UI-113] ADR 243 decision 5: where a log is kept and no trace runs (the Mac), a showing after a hide the stuck check
 * doesn't measure: its probe in the check's words, when it took a second or more or failed, with Evolu's events while
 * *Detailed timing* is on; no pause is claimed. A probe still waiting when the page is hidden again writes nothing.
 */
export function shortShowings(
  onShowing: (listener: (showing: ProbedShowing) => void) => void,
  log: Pick<DiagnosticLog, 'log'>,
  life: Pick<PageLife, 'onHidden'>,
  d: ShortShowingDeps,
): void {
  let hides = 0;
  life.onHidden(() => {
    hides += 1;
  });
  onShowing((showing) => {
    const { hiddenMs } = showing;
    if (hiddenMs === null || stuckChecked(hiddenMs)) return; // a start's first showing, or one the stuck check measures
    const hidesThen = hides;
    const probe = showing.probe();
    const write = (o: { answeredMs: number } | { failed: unknown }) => {
      if (hides !== hidesThen || !shortShowingWritten(hiddenMs, o)) return;
      const outcome = 'failed' in o ? { failed: failureKind(o.failed) } : o;
      const events = d.detailed() ? d.eventsSince(probe.sentAt).map((e) => e.name) : undefined;
      void log.log('stuck', stuckDetail(hiddenMs, outcome, events)).catch(reportLogFailure);
    };
    probe.answer.then(
      () => write({ answeredMs: d.now() - showing.shownAt }),
      (failed: unknown) => {
        consoleOnly('the showing’s probe', failed); // its line below: never two (ADR 243 decision 3)
        write({ failed });
      },
    );
  });
}
