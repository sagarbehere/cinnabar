// [UI-113] ADR 233: the page shown again after a long hide probes the database; a database stuck in WebKit's stall
// (ADR 224) and no write waiting, the app reloads, which ends every worker. Core decides and words the line
// (`stuckChecked`, `stuckReloads`, `stuckDetail`); this wires the probe, the page's life, the writes waiting and the reload.
import {
  STUCK_WAIT_MS,
  stuckChecked,
  stuckDetail,
  stuckReloads,
  type LogDetail,
  type StuckOutcome,
} from '@cinnabar/core';
import { failureKind } from '@cinnabar/storage/failure-words';
import { timerNow } from '@cinnabar/ui/logic';
import { logRaw } from './errors';
import type { PageLife } from './page-life';
import type { WakeShell } from './tauri-wakes';

export interface StuckReloadDeps {
  now: () => number;
  /** Resolves after `ms`. */
  wait: (ms: number) => Promise<void>;
  /** The database's probe (storage's `ping`): resolves when the database worker has run it. */
  ping: () => Promise<unknown>;
  /** ADR 233 decision 4: the writes Evolu hasn't confirmed (storage's `unconfirmedWrites`). */
  unconfirmedWrites: () => number;
  life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden'>;
  /** Writes the always-on line (ADR 233 decision 3). */
  log: (detail: LogDetail) => Promise<void>;
  reload: () => void;
  report: (error: unknown) => void;
}

/** What one checked showing waits on: the probe's answer, the time limit, or the page hidden again. */
type Settled = { answered: number } | { failed: unknown } | { late: true } | { hidden: number };

/**
 * ADR 233: listens to the page's life from now. A page shown at the start counts as shown before (decision 1: never its
 * first showing, as a launch for a wake's is); each later showing after a long hide is checked, at most one reload a
 * showing, its line written each time.
 */
export function stuckReload(d: StuckReloadDeps): void {
  let shownBefore = d.life.shown();
  let hiddenAt: number | null = null;
  let hidden: ((at: number) => void) | null = null;
  d.life.onHidden(() => {
    hiddenAt = d.now();
    hidden?.(hiddenAt);
  });
  d.life.onShown(() => {
    const shownAt = d.now();
    const hiddenMs = hiddenAt === null ? null : shownAt - hiddenAt;
    const checked = stuckChecked({ shownBefore, hiddenMs });
    shownBefore = true;
    if (!checked || hiddenMs === null) return;
    const hiddenAgain = new Promise<Settled>((resolve) => (hidden = (at) => resolve({ hidden: at - shownAt })));
    const answer = d.ping().then(
      (): Settled => ({ answered: d.now() - shownAt }),
      (failed: unknown): Settled => ({ failed }),
    );
    check(d, { hiddenMs, answer, hiddenAgain })
      .catch(d.report)
      .finally(() => (hidden = null));
  });
}

/** One checked showing: the line for how it went, and the reload when the database is stuck and nothing waits. */
async function check(
  d: StuckReloadDeps,
  s: { hiddenMs: number; answer: Promise<Settled>; hiddenAgain: Promise<Settled> },
): Promise<void> {
  const write = (o: StuckOutcome) => d.log(stuckDetail(s.hiddenMs, o));
  const first = await Promise.race([
    s.answer,
    s.hiddenAgain,
    d.wait(STUCK_WAIT_MS).then((): Settled => ({ late: true })),
  ]);
  if ('failed' in first) {
    d.report(first.failed);
    return write({ failed: failureKind(first.failed) });
  }
  if ('answered' in first) return write({ answeredMs: first.answered });
  if ('hidden' in first) return; // hidden again within the limit: the page slept, nothing was measured
  const waiting = d.unconfirmedWrites();
  if (stuckReloads(waiting)) {
    await write({ reloaded: true }); // the shell's file, which the stuck worker doesn't hold
    return d.reload();
  }
  const then = await Promise.race([s.answer, s.hiddenAgain]); // waits out the stall, as before, nothing lost
  if ('answered' in then) return write({ waiting, answeredMs: then.answered });
  if ('hidden' in then) return write({ waiting, hiddenAgainMs: then.hidden });
  if ('failed' in then) {
    d.report(then.failed);
    return write({ failed: failureKind(then.failed) });
  }
}

/** [UI-113] ADR 233 on this device: where the diagnostic log is (iOS), over the database opened; elsewhere nothing. */
export function deviceStuckReload(
  opened: { ping: () => Promise<unknown>; unconfirmedWrites: () => number },
  wakes: WakeShell | null,
  life: StuckReloadDeps['life'],
  reload: () => void,
): void {
  if (!wakes) return;
  stuckReload({
    now: timerNow,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    ping: opened.ping,
    unconfirmedWrites: opened.unconfirmedWrites,
    life,
    log: (detail) => wakes.log('stuck', detail),
    reload,
    report: (e) => logRaw('the diagnostic log', e),
  });
}
