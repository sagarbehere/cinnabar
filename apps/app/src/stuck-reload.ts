// [UI-113] ADR 233: the page shown again after a long hide probes the database; a database stuck in WebKit's stall
// (ADR 224), the app reloads, which ends every worker, but only when nothing would be lost: no write Evolu hasn't
// confirmed, no job queued before the showing still waiting (its writes not yet made), nothing pressed, tapped or typed
// since the showing (a command queued behind the stuck database, or text typed after the hide kept what was typed),
// and the page still shown. Core decides and words the line (`stuckChecked`, `stuckReloads`, `stuckDetail`); this wires
// the probe, the page's life, the queue, the person's input and the reload.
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
import type { Runner } from './runner';
import type { WakeShell } from './tauri-wakes';

export interface StuckReloadDeps {
  now: () => number;
  /** Resolves after `ms`. */
  wait: (ms: number) => Promise<void>;
  /** The database's probe (storage's `ping`): resolves when the database worker has run it. */
  ping: () => Promise<unknown>;
  /** ADR 233 decision 4: the writes Evolu hasn't confirmed (storage's `unconfirmedWrites`). */
  unconfirmedWrites: () => number;
  /** The queue's marks: a job queued before the showing and still waiting hasn't made its writes. */
  queue: Pick<Runner, 'queuedSoFar' | 'oldestWaiting'>;
  /** When the person last pressed a key, tapped, clicked or typed, by `now`'s clock; null if never. */
  lastInput: () => number | null;
  life: Pick<PageLife, 'shown' | 'onShown' | 'onHidden'>;
  /** Writes the always-on line (ADR 233 decision 3). */
  log: (detail: LogDetail) => Promise<void>;
  reload: () => void;
  report: (error: unknown) => void;
}

/** What one checked showing waits on: the probe's answer, the time limit, or the page hidden again. */
type Settled = { answered: number } | { failed: unknown } | { late: true } | { hidden: number };

/** A checked showing: when it was shown, the hide before it, the queue's mark then, and what it waits on. */
interface Showing {
  shownAt: number;
  hiddenMs: number;
  mark: number;
  answer: Promise<Settled>;
  hiddenAgain: Promise<Settled>;
}

/**
 * ADR 233: listens to the page's life from now. A page shown at the start counts as shown before (decision 1: never its
 * first showing, as a launch for a wake's is); each later showing after a long hide is checked, at most one reload a
 * showing, its line written each time it is measured.
 */
export function stuckReload(d: StuckReloadDeps): void {
  let shownBefore = d.life.shown();
  let visible = d.life.shown();
  let hiddenAt: number | null = null;
  let hidden: ((at: number) => void) | null = null;
  d.life.onHidden(() => {
    if (!visible) return; // a second word of the same hide (`pagehide` after `visibilitychange`)
    visible = false;
    hiddenAt = d.now();
    hidden?.(hiddenAt);
  });
  d.life.onShown(() => {
    visible = true;
    const shownAt = d.now();
    const hiddenMs = hiddenAt === null ? null : shownAt - hiddenAt;
    const checked = stuckChecked({ shownBefore, hiddenMs });
    shownBefore = true;
    if (!checked || hiddenMs === null) return;
    let resolveHide: (at: number) => void = () => undefined;
    const hiddenAgain = new Promise<Settled>((resolve) => (resolveHide = (at) => resolve({ hidden: at - shownAt })));
    const mine = (at: number) => resolveHide(at);
    hidden = mine;
    const answer = d.ping().then(
      (): Settled => ({ answered: d.now() - shownAt }),
      (failed: unknown): Settled => ({ failed }),
    );
    check(d, { shownAt, hiddenMs, mark: d.queue.queuedSoFar(), answer, hiddenAgain })
      .catch(d.report)
      .finally(() => {
        if (hidden === mine) hidden = null; // never a later showing's
      });
  });
}

/** ADR 233 decision 2, made exact: what a reload now would lose, counted as writes waiting. */
function waitingNow(d: StuckReloadDeps, s: Showing): number {
  const oldest = d.queue.oldestWaiting();
  const queuedBefore = oldest !== null && oldest < s.mark ? 1 : 0;
  const input = d.lastInput();
  const touched = input !== null && input >= s.shownAt ? 1 : 0;
  return d.unconfirmedWrites() + queuedBefore + touched + (d.life.shown() ? 0 : 1);
}

/** One checked showing: the line for how it went, and the reload when the database is stuck and nothing waits. */
async function check(d: StuckReloadDeps, s: Showing): Promise<void> {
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
    d.report(then.failed);
    return write({ failed: failureKind(then.failed) });
  }
}

/** [UI-113] ADR 233 on this device: where the diagnostic log is (iOS), over the database opened and the store's queue. */
export function deviceStuckReload(
  opened: { ping: () => Promise<unknown>; unconfirmedWrites: () => number },
  o: {
    wakes: WakeShell | null;
    queue: StuckReloadDeps['queue'];
    life: StuckReloadDeps['life'];
    win: Pick<Window, 'addEventListener'>;
    reload: () => void;
  },
): void {
  const { wakes } = o;
  if (!wakes) return;
  let lastInput: number | null = null;
  // the person's own input, seen first (capture): a key, a tap or click, typing or pasting
  for (const type of ['keydown', 'pointerdown', 'input', 'paste'] as const)
    o.win.addEventListener(type, () => void (lastInput = timerNow()), { capture: true });
  stuckReload({
    now: timerNow,
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    ping: opened.ping,
    unconfirmedWrites: opened.unconfirmedWrites,
    queue: o.queue,
    lastInput: () => lastInput,
    life: o.life,
    log: (detail) => wakes.log('stuck', detail),
    reload: o.reload,
    report: (e) => logRaw('the diagnostic log', e),
  });
}
