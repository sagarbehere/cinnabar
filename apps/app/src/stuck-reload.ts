// [UI-113] ADR 233: the page shown again after a long hide probes the database; a database stuck in WebKit's stall
// (ADR 224), the app reloads, which ends every worker, but only when nothing would be lost: no write Evolu hasn't
// confirmed, no job queued before or by the hide still waiting (its writes not yet made: a command, a key, the hide's own
// keeping of what was typed; ADR 233's amendment: what the app posts while hidden or coming back, as the window's focus does, a
// start does again, so it counts for nothing), nothing pressed, tapped or typed since the showing (a command queued behind the stuck database, or text typed after the hide kept what was typed),
// nothing open over the list (a form or a draft may hold text only in memory), and the page still shown. Core decides and words the line (`stuckChecked`, `stuckReloads`, `stuckDetail`); this wires
// the probe, the page's life, the queue, the person's input and the reload.
import {
  STUCK_WAIT_MS,
  stuckChecked,
  stuckDetail,
  stuckReloads,
  stuckWaiting,
  type LogDetail,
  type StuckOutcome,
} from '@cinnabar/core';
import { failureKind } from '@cinnabar/storage/failure-words';
import { timerNow, windowWait } from '@cinnabar/ui/logic';
import { consoleOnly, reportLogFailure } from './errors';
import type { Host } from './host';
import type { PageLife } from './page-life';
import type { ProbedShowing } from './showing-probe';
import type { Runner } from './runner';
import type { DiagnosticLog } from './tauri-wakes';

export interface StuckReloadDeps {
  now: () => number;
  /** Resolves after `ms`. */
  wait: (ms: number) => Promise<void>;
  /** ADR 233 decision 4: the writes Evolu hasn't confirmed (storage's `unconfirmedWrites`). */
  unconfirmedWrites: () => number;
  /** The queue's marks (a job queued before or by the hide and still waiting hasn't made its writes), and whether anything is open over the list. */
  guards: Pick<Runner, 'queuedSoFar' | 'oldestWaiting'> & { somethingOpen: () => boolean };
  /** When the person last pressed a key, tapped, clicked or typed, by `now`'s clock; null if never. */
  lastInput: () => number | null;
  /** The page: whether it is shown now, and each hide (`page-life.ts`, which tells a hide once). */
  life: Pick<PageLife, 'shown' | 'onHidden'>;
  /** Each showing with how long it was hidden and its one probe of the database (`showing-probe.ts`). */
  onShowing: (listener: (showing: ProbedShowing) => void) => void;
  /** Writes the always-on line (ADR 233 decision 3). */
  log: (detail: LogDetail) => Promise<void>;
  reload: () => void;
  /** A probe that failed: its own line says so (ADR 243 decision 3: never a second), the console the rest. */
  probeFailed: (error: unknown) => void;
  /** A line that couldn't be written. */
  logFailed: (error: unknown) => void;
}

/** What one checked showing waits on: the probe's answer, the time limit, or the page hidden again. */
type Settled = { answered: number } | { failed: unknown } | { late: true } | { hidden: number };

/** A checked showing: when it was shown, the hide before it, the queue's mark at that hide, and what it waits on. */
interface Showing {
  shownAt: number;
  hiddenMs: number;
  mark: number;
  answer: Promise<Settled>;
  hiddenAgain: Promise<Settled>;
}

/**
 * ADR 233: listens to the page's life from now. A showing with no hide behind it (a launch for a wake's first) is never
 * checked (decision 1); each showing after a long hide is, at most one reload a showing, its line written each time it
 * is measured.
 */
export function stuckReload(d: StuckReloadDeps): void {
  let markAtHide = 0;
  let hidden: ((at: number) => void) | null = null;
  d.life.onHidden(() => {
    // ADR 233's amendment: the mark once every listener of this hide has run (they run in one go), so the hide's own
    // jobs (what was typed, kept) count, whatever order they were registered in; what comes after doesn't
    queueMicrotask(() => (markAtHide = d.guards.queuedSoFar()));
    hidden?.(d.now());
  });
  d.onShowing(({ shownAt, hiddenMs, probe }) => {
    if (!stuckChecked(hiddenMs)) return;
    let resolveHide: (at: number) => void = () => undefined;
    const hiddenAgain = new Promise<Settled>((resolve) => (resolveHide = (at) => resolve({ hidden: at - shownAt })));
    const mine = (at: number) => resolveHide(at);
    hidden = mine;
    const answer = probe().answer.then(
      (): Settled => ({ answered: d.now() - shownAt }),
      (failed: unknown): Settled => ({ failed }),
    );
    check(d, { shownAt, hiddenMs, mark: markAtHide, answer, hiddenAgain })
      .catch(d.logFailed)
      .finally(() => {
        if (hidden === mine) hidden = null; // never a later showing's
      });
  });
}

/** ADR 233 decision 2, made exact: what a reload now would lose, counted as writes waiting. */
const waitingNow = (d: StuckReloadDeps, s: Showing): number =>
  stuckWaiting({
    unconfirmed: d.unconfirmedWrites(),
    oldestQueued: d.guards.oldestWaiting(),
    mark: s.mark,
    lastInput: d.lastInput(),
    shownAt: s.shownAt,
    open: d.guards.somethingOpen(),
    shown: d.life.shown(),
  });

/** One checked showing: the line for how it went, and the reload when the database is stuck and nothing waits. */
async function check(d: StuckReloadDeps, s: Showing): Promise<void> {
  const write = (o: StuckOutcome) => d.log(stuckDetail(s.hiddenMs, o));
  const first = await Promise.race([
    s.answer,
    s.hiddenAgain,
    d.wait(STUCK_WAIT_MS).then((): Settled => ({ late: true })),
  ]);
  if ('failed' in first) {
    d.probeFailed(first.failed);
    return write({ failed: failureKind(first.failed) });
  }
  if ('answered' in first) return write({ answeredMs: first.answered });
  if ('hidden' in first) return; // hidden again within the limit: the page slept, nothing was measured
  let waiting = waitingNow(d, s);
  if (stuckReloads(waiting)) {
    await write({ reloaded: true }); // the shell's file, which the stuck worker doesn't hold
    waiting = waitingNow(d, s); // anything that came while the line was written
    if (stuckReloads(waiting)) return d.reload();
    await write({ calledOff: waiting });
  }
  const then = await Promise.race([s.answer, s.hiddenAgain]); // waits out the stall, as before, nothing lost
  if ('answered' in then) return write({ waiting, answeredMs: then.answered });
  if ('hidden' in then) return write({ waiting, hiddenAgainMs: then.hidden });
  if ('failed' in then) {
    d.probeFailed(then.failed);
    return write({ failed: failureKind(then.failed) });
  }
}

/**
 * [UI-113] ADR 233 on this device, over the database opened and the store's queue: a native app's one window, whose
 * reload ends every worker (a browser's other tabs may hold the same one). The line goes to the diagnostic log, which
 * the iOS and Mac builds keep (ADR 242's amendment decision 5), the only native ones made; without one, no check (ADR 243).
 */
export function deviceStuckReload(
  opened: { unconfirmedWrites: () => number },
  o: {
    host: Pick<Host, 'oneWindow'>;
    /** The diagnostic log, where one is kept (iOS, the Mac; a dev build's kept in memory). */
    log: DiagnosticLog | null;
    onShowing: StuckReloadDeps['onShowing'];
    guards: StuckReloadDeps['guards'];
    /** The window's last input (`input-mode.ts`, its one listener). */
    lastInput: StuckReloadDeps['lastInput'];
    life: StuckReloadDeps['life'];
    reload: () => void;
  },
): void {
  const { log } = o;
  if (!o.host.oneWindow || !log) return; // the iOS and Mac builds keep a log; a browser tab is never checked
  stuckReload({
    now: timerNow,
    wait: windowWait,
    unconfirmedWrites: opened.unconfirmedWrites,
    guards: o.guards,
    lastInput: o.lastInput,
    life: o.life,
    onShowing: o.onShowing,
    log: (detail) => log.log('stuck', detail),
    reload: o.reload,
    probeFailed: (e) => consoleOnly('the stuck check’s probe', e),
    logFailed: reportLogFailure,
  });
}
