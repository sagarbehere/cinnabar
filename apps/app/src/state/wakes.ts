// [UI-108] [UI-113] ADR 208: what the page does when iOS wakes the app in the background: it waits for sync to bring the
// account up to date (at most `WAKE_SYNC_BUDGET_MS`), plans the reminders in a job, and tells iOS it is done, writing each
// step to the wake log; and the log as Settings → Notifications shows and copies it.
import {
  connectionFor,
  readWakeLog,
  syncAtBudget,
  WAKE_SYNC_BUDGET_MS,
  WAKE_WORDS,
  syncSeconds,
  wakeLine,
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

type SyncWait = { step: 'synced'; ms: number } | { step: 'unsynced'; doing: string } | { step: 'local' };

/**
 * Resolves once sync is up to date after `since` (a round completed since the wake began), or the budget ran out;
 * at once when this device doesn't sync or is paused.
 */
function waitForSync(
  d: Pick<WakesDeps, 'sync' | 'watchSyncStatus' | 'now' | 'timers'>,
  since: number,
): Promise<SyncWait> {
  if (connectionFor(d.sync()) === null) return Promise.resolve({ step: 'local' });
  return new Promise((resolve) => {
    let stop: (() => void) | null = null;
    let ended = false;
    let last: SyncStatus | null = null;
    const end = (wait: SyncWait) => {
      if (ended) return;
      ended = true;
      d.timers.clear(timer);
      stop?.();
      resolve(wait);
    };
    const timer = d.timers.set(() => end({ step: 'unsynced', doing: syncAtBudget(last, since) }), WAKE_SYNC_BUDGET_MS);
    stop = d.watchSyncStatus((status) => {
      last = status;
      if (status.state === 'synced' && status.upToDateSince >= since) end({ step: 'synced', ms: d.now() - since });
    });
    if (ended) stop(); // the status was already up to date when watched
  });
}

/** [UI-113] The wait's line: the seconds sync took, what it was doing when the budget ran out, or that nothing syncs. */
function logWait(shell: WakeShell, wait: SyncWait): Promise<void> {
  if (wait.step === 'synced') return shell.log('synced', syncSeconds(wait.ms));
  return wait.step === 'unsynced' ? shell.log('unsynced', wait.doing) : shell.log('local');
}

export function createWakes(d: WakesDeps) {
  const { shell } = d;

  /** A wake, if one waits for the page: each step logged; any failure logged and iOS told, never thrown (no one is there to see it). */
  async function handle(launched: boolean): Promise<void> {
    if (!shell || !(await shell.take())) return;
    const since = d.now();
    try {
      // A wake that launched the app says how long the app took to start, so a slow wake shows where its time went.
      await shell.log('heard', launched ? syncSeconds(shell.upMs()) : 'running');
      const wait = await waitForSync(d, since);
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

  const run = (launched: boolean) => void handle(launched).catch((e: unknown) => logRaw('a background wake', e));

  return {
    /** After the start: wakes from now on, and one that launched the app before the page listened; a failure to listen is logged, never stops the app (B-145). */
    start: (): void => {
      if (!shell) return;
      // A wake heard while the page runs found the app running; one claimed after the start launched it.
      shell
        .onWake(() => run(false))
        .then(
          () => run(true),
          (e: unknown) => logRaw('listening for background wakes', e),
        );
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
    lines: (): string[] | null => (shell ? (d.state.wakeLog ?? []).map((e) => wakeLine(e, d.timeOf)).reverse() : null),
    /**
     * [UI-113] *Copy*, at its click: the log as shown (read when the section opened), oldest first, started while the
     * click is handled (iOS allows the clipboard only then, ADR 144), then said in turn, as sync's copies are.
     */
    copy: () =>
      copyNow(
        d,
        (d.state.wakeLog ?? []).map((e) => wakeLine(e, d.timeOf)).join('\n'),
        WAKE_WORDS.copied,
        'Copy the background wakes',
      ),
  };
}
