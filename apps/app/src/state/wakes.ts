// [UI-108] [UI-113] ADR 208: what the page does when iOS wakes the app in the background: it waits for sync to bring the
// account up to date (at most `WAKE_SYNC_BUDGET_MS`), plans the reminders in a job, and tells iOS it is done, writing each
// step to the wake log; and the log as Settings → Notifications shows and copies it.
import {
  connectionFor,
  readWakeLog,
  syncAtBudget,
  syncStepDetail,
  WAKE_MAX_MS,
  WAKE_SYNC_BUDGET_MS,
  WAKE_WORDS,
  syncSeconds,
  wakeLines,
  type SyncSetup,
} from '@cinnabar/core';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import type { Timers } from '@cinnabar/ui/logic';
import { logRaw, reasonOf } from '../errors';
import type { Runner, SectionDeps } from '../runner';
import type { WakeShell } from '../tauri-wakes';
import type { AppState } from './app-state';
import { copyNow } from './copy-now';

export interface WakesDeps {
  shell: WakeShell | null;
  state: AppState;
  enqueueOrThrow: Runner['enqueueOrThrow'];
  post: SectionDeps['post'];
  /** [UI-108] Inside a job: the reminders' plan, as after a refresh. */
  plan: () => Promise<void>;
  /** How this device syncs now: the connection a wake waits on (`connectionFor`). */
  sync: () => SyncSetup | null;
  watchSyncStatus: (listener: (status: SyncStatus) => void) => () => void;
  now: () => number;
  timers: Timers;
  copy: (text: string) => Promise<void>;
  toast: (message: string) => void;
  /** [UI-113] A time as the sync status words it ([UI-98]). */
  timeOf: (at: number) => string;
}

/** One wake as the page runs it: whether iOS has ended it, and how to end its wait then (review F3 of 1ede575: per wake). */
interface Wake {
  over: boolean;
  end: (() => void) | null;
}

/** `over`: iOS ended the wake, or the wait resumed after it must have (ADR 208's second amendment): nothing more is written. */
type SyncWait =
  { step: 'synced'; ms: number } | { step: 'unsynced'; doing: string } | { step: 'local' } | { step: 'over' };

/**
 * Resolves once sync is up to date after `since` (a round completed since the wake began), or the budget ran out, or
 * the wake is over (`over`: iOS's expiry, or the clock past `WAKE_MAX_MS` when a frozen wait runs on); at once when this
 * device doesn't sync or is paused. [UI-113] Each change of sync's words meanwhile is logged with its time (`progress`).
 */
function waitForSync(
  d: Pick<WakesDeps, 'sync' | 'watchSyncStatus' | 'now' | 'timers'>,
  since: number,
  o: { progress: (words: string, ms: number) => void; wake: Wake },
): Promise<SyncWait> {
  if (connectionFor(d.sync()) === null) return Promise.resolve({ step: 'local' });
  return new Promise((resolve) => {
    let stop: (() => void) | null = null;
    let ended = false;
    let last: SyncStatus | null = null;
    let said: string | null = null;
    const end = (wait: SyncWait) => {
      if (ended) return;
      ended = true;
      d.timers.clear(timer);
      stop?.();
      resolve(d.now() - since > WAKE_MAX_MS ? { step: 'over' } : wait); // by the clock: a timer frozen with the app proves nothing
    };
    const timer = d.timers.set(() => end({ step: 'unsynced', doing: syncAtBudget(last) }), WAKE_SYNC_BUDGET_MS);
    o.wake.end = () => end({ step: 'over' });
    if (o.wake.over) end({ step: 'over' }); // iOS ended it before the wait began (while `heard` was written)
    stop = d.watchSyncStatus((status) => {
      last = status;
      if (status.state === 'synced' && status.upToDateSince >= since)
        return end({ step: 'synced', ms: d.now() - since });
      const words = syncAtBudget(status);
      if (words !== said && !ended) o.progress(words, d.now() - since);
      said = words;
    });
    if (ended) stop(); // the status was already up to date when watched
  });
}

/** [UI-113] The wait's line: the seconds sync took, what it was doing when the budget ran out, or that nothing syncs. */
function logWait(shell: WakeShell, wait: Exclude<SyncWait, { step: 'over' }>): Promise<void> {
  if (wait.step === 'synced') return shell.log('synced', syncSeconds(wait.ms));
  return wait.step === 'unsynced' ? shell.log('unsynced', wait.doing) : shell.log('local');
}

export function createWakes(d: WakesDeps) {
  const { shell } = d;
  /** The wake under way, which iOS's expiry ends (the shell's `background-wake-ended`); null between wakes. */
  let current: Wake | null = null;

  /** A wake, if one waits for the page: each step logged; any failure logged and iOS told, never thrown (no one is there to see it). */
  async function handle(): Promise<void> {
    if (!shell || !(await shell.take())) return;
    const wake: Wake = { over: false, end: null };
    current = wake; // a newer wake replaces it; the shell ended the older task
    const since = d.now();
    try {
      // The page's age: beside the shell's `woken`, it shows whether iOS had to start the app for this wake.
      await shell.log('heard', syncSeconds(shell.upMs()));
      const wait = await waitForSync(d, since, {
        // [UI-113] written as it happens, so what sync did before iOS ended the wake is in the log
        progress: (words, ms) =>
          void shell.log('sync', syncStepDetail(words, ms)).catch((e: unknown) => logRaw('the wake log', e)),
        wake,
      });
      if (current === wake) current = null; // never a newer wake's
      // iOS ended it (its line is the shell's): nothing in its name now, the next start plans; `done` ends a task still kept
      // when only the clock said so (review F4 of 1ede575), and is nothing when iOS's expiry already did
      if (wait.step === 'over') return await shell.done(false);
      await logWait(shell, wait);
      await d.enqueueOrThrow(d.plan, 'Plan reminders as iOS woke the app');
      await shell.log('planned');
      await shell.done(true);
    } catch (error) {
      logRaw('a background wake', error); // the console, and the wake log below, which the owner reads ([UI-113])
      await shell.log('failed', reasonOf(error)).catch((e: unknown) => logRaw('the wake log', e));
      await shell.done(false);
    }
  }

  const run = () => void handle().catch((e: unknown) => logRaw('a background wake', e));

  return {
    /** After the start: wakes from now on, and one that launched the app before the page listened; a failure to listen is logged, never stops the app (B-145). */
    start: (): void => {
      if (!shell) return;
      shell.onWake(run).then(run, (e: unknown) => logRaw('listening for background wakes', e));
      shell
        .onEnded(() => {
          if (!current) return;
          current.over = true;
          current.end?.();
        })
        .catch((e: unknown) => logRaw('listening for background wakes', e));
    },
    /** The page goes to the background: a wake asked for (the shell logs iOS's answer). */
    hidden: (): void => {
      shell?.ask().catch((e: unknown) => logRaw('asking iOS for a wake', e));
    },
    /** Inside a job, when Settings → Notifications opens: the log as kept. */
    read: async () => {
      if (shell) d.state.wakeLog = readWakeLog(await shell.read());
    },
    /** [UI-113] The lines Settings shows, newest first; null without wakes. */
    lines: (): string[] | null => (shell ? wakeLines(d.state.wakeLog ?? [], d.timeOf).reverse() : null),
    /** [UI-113] *Clear*, in its turn: the log emptied on this device, shown empty at once, and said. */
    clear: () =>
      d.post(async () => {
        if (!shell) return;
        await shell.clear();
        d.state.wakeLog = [];
        d.toast(WAKE_WORDS.cleared);
      }, 'Clear the background wakes'),
    /**
     * [UI-113] *Copy*, at its click: the log as shown (read when the section opened), oldest first, started while the
     * click is handled (iOS allows the clipboard only then, ADR 144), then said in turn, as sync's copies are.
     */
    copy: () =>
      copyNow(d, wakeLines(d.state.wakeLog ?? [], d.timeOf).join('\n'), WAKE_WORDS.copied, 'Copy the background wakes'),
  };
}
