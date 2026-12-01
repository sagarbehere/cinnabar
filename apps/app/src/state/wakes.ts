// [UI-108] [UI-113] ADR 208: what the page does when iOS wakes the app in the background: it waits for sync to bring the
// account up to date (at most `WAKE_SYNC_BUDGET_MS`), plans the reminders in a job, and tells iOS it is done, writing each
// step to the wake log; and the log as Help → Diagnostics shows and copies it ([UI-116]).
import {
  busyDetail,
  clickDetail,
  type ClickKind,
  type NotifyPermission,
  permissionDetail,
  failedDetail,
  secondsDetail,
  unsyncedDetail,
  connectionFor,
  planDetail,
  DETAILED_TIMING,
  diagnosticLines,
  diagnosticsHeader,
  readLocal,
  writeLocal,
  readWakeLog,
  stageLines,
  syncAtBudget,
  TRACE_JOB_MS,
  syncStepDetail,
  wakeOverAt,
  wakeSynced,
  WAKE_SYNC_BUDGET_MS,
  WAKE_WORDS,
  wakeSummaryLines,
  type DeviceFacts,
  type ReminderPlan,
  type SyncSetup,
  guardedDetail,
  latePaintDetail,
} from '@cinnabar/core';
import type { CollectedTrace, LocalState, SyncStatus } from '@cinnabar/storage/adapter';
import { CLICK_GUARD_CAP_MS, timerNow, WAKE_ALIVE_MS, type Timers } from '@cinnabar/ui/logic';
import { failureKind } from '@cinnabar/storage/failure-words';
import { consoleOnly, reportError, reportLogFailure } from '../errors';
import type { JobListener } from '../job-measure';
import type { Runner, SectionDeps } from '../runner';
import type { DiagnosticLog, TakenWake, WakeShell } from '../tauri-wakes';
import type { AppState } from './app-state';
import type { GuardNote } from './click-guard';
import { copyNow } from './copy-now';

export interface WakesDeps {
  /** [UI-113] The diagnostic log, where one is kept (iOS, the Mac): its start line, *Detailed timing*, Help → Diagnostics. */
  log: DiagnosticLog | null;
  /** [UI-108] iOS's background wakes, on that log; null elsewhere. */
  wakes: WakeShell | null;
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
  /** [UI-82] Which build this is, as Help → About says it: the copy's header names it (ADR 232 decision 2, ADR 235). */
  version: string;
  /** Where *Detailed timing* is kept (`DETAILED_TIMING`). */
  localState: LocalState;
}

/** One wake as the page runs it: whether it has been ended (by iOS, or by the shell at 27 s), and how to end its wait then, per wake. */
interface Wake {
  /** The shell's id for it (`TakenWake`). */
  id: number;
  /** When iOS woke the app for it, by the page's clock (`TakenWake`'s age): its end, `WAKE_END_MS`, counts from here. */
  woken: number;
  over: boolean;
  end: (() => void) | null;
}

/** `over`: the wake was ended (by iOS, or by the shell at 27 s), or the wait resumed after it must have been: nothing more is written. */
type SyncWait =
  | { step: 'synced'; ms: number }
  | { step: 'unsynced'; doing: SyncStatus | null }
  | { step: 'local' }
  | { step: 'over' };

/**
 * Resolves once sync is up to date after `since` (a round completed since the wake began), or the budget ran out, or
 * the wake is over (`over`: ended by iOS or the shell, or the clock `WAKE_END_MS` past iOS's waking when a frozen wait runs on); at once when this
 * device doesn't sync or is paused. [UI-113] Each change of sync's words meanwhile is logged with its time (`progress`).
 */
function waitForSync(
  d: Pick<WakesDeps, 'sync' | 'watchSyncStatus' | 'now' | 'timers'>,
  since: number,
  o: { progress: (status: SyncStatus, ms: number) => void; wake: Wake },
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
      // by the clock, from iOS's waking: a timer frozen with the app proves nothing, and the shell ends the wake then
      resolve(wakeOverAt(d.now(), o.wake.woken) ? { step: 'over' } : wait);
    };
    const timer = d.timers.set(() => end({ step: 'unsynced', doing: last }), WAKE_SYNC_BUDGET_MS);
    o.wake.end = () => end({ step: 'over' });
    if (o.wake.over) end({ step: 'over' }); // iOS ended it before the wait began (while `heard` was written)
    stop = d.watchSyncStatus((status) => {
      last = status;
      if (wakeSynced(status, since)) return end({ step: 'synced', ms: d.now() - since });
      const words = syncAtBudget(status);
      if (words !== said && !ended) o.progress(status, d.now() - since);
      said = words;
    });
    if (ended) stop(); // the status was already up to date when watched
  });
}

/** [UI-113] The wait's line: the seconds sync took, what it was doing when the budget ran out, or that nothing syncs. */
function logWait(shell: WakeShell, wait: Exclude<SyncWait, { step: 'over' }>): Promise<void> {
  if (wait.step === 'synced') return shell.log('synced', secondsDetail(wait.ms));
  return wait.step === 'unsynced' ? shell.log('unsynced', unsyncedDetail(wait.doing)) : shell.log('local');
}

/** The wake the page runs now, which iOS's expiry or the shell's end at 27 s ends (`background-wake-ended`); null between wakes. */
type Running = { current: Wake | null };

/**
 * A wake the shell called the page for (ADR 231): each step logged; any failure logged and iOS told, never thrown (no one
 * is there to see it). `done` names this wake, so it never ends a later one's task; nothing when iOS ended it.
 */
async function handleWake(d: WakesDeps, shell: WakeShell, running: Running, taken: TakenWake): Promise<void> {
  const { id } = taken;
  const wake: Wake = { id, woken: d.now() - taken.ageMs, over: false, end: null };
  wakeEnded(running, running.current?.id); // the shell ended the older wake's task: it writes nothing more (review N2 of 4655e59)
  running.current = wake;
  const since = d.now();
  const done = (success: boolean) => shell.done(id, success);
  // [UI-113] ADR 232 decision 3: while the wake runs, the page says it runs, so a wake iOS ends says when it last did
  let beat: unknown = null;
  const alive = () => {
    shell.alive(id).catch(reportLogFailure);
    beat = d.timers.set(alive, WAKE_ALIVE_MS);
  };
  alive();
  try {
    // The page's age: beside the shell's `woken`, it shows whether iOS had to start the app for this wake.
    await shell.log('heard', secondsDetail(shell.upMs()));
    const wait = await waitForSync(d, since, {
      // [UI-113] written as it happens, so what sync did before iOS ended the wake is in the log
      progress: (status, ms) => void shell.log('sync', syncStepDetail(status, ms)).catch(reportLogFailure),
      wake,
    });
    // iOS or the shell ended it (the line is the shell's): nothing in its name now, the next start plans; `done` ends a task
    // still kept when only the clock said so
    if (wait.step === 'over') return await done(false);
    await logWait(shell, wait);
    if (wake.over) return; // ended as the line was written: no plan in its name
    await d.enqueueOrThrow(d.plan, 'Plan reminders as iOS woke the app');
    if (wake.over) return; // ended during the plan: no line after the shell's
    await shell.log('planned');
    await done(true);
  } catch (error) {
    // [UI-113] ADR 243 decision 3: the wake's own line, which the owner reads, never two; a wake already ended has none
    if (wake.over) reportError('a background wake', error);
    else {
      consoleOnly('a background wake', error);
      await shell.log('failed', failedDetail(failureKind(error))).catch(reportLogFailure);
    }
    await done(false);
  } finally {
    d.timers.clear(beat);
    if (running.current === wake) running.current = null; // never a newer wake's
  }
}

/** iOS or the shell has ended wake `id` (or the shell replaced it): if it is the one running, its wait ends and nothing more is written in its name. */
function wakeEnded(running: Running, id: number | undefined): void {
  if (!running.current || running.current.id !== id) return;
  running.current.over = true;
  running.current.end?.();
}

/** [UI-116] Inside a job, as Help → Diagnostics opens: the log as kept, read again; nothing where none is kept. */
export const diagnosticsReader =
  (state: Pick<AppState, 'wakeLog'>, log: DiagnosticLog | null) => async (): Promise<void> => {
    if (log) state.wakeLog = readWakeLog(await log.read());
  };

/** [UI-113] *Clear*'s job: the log emptied on this device, shown empty at once, and said. */
async function clearLog(d: WakesDeps, log: DiagnosticLog): Promise<void> {
  await log.clear();
  d.state.wakeLog = [];
  d.toast(WAKE_WORDS.cleared);
}

export function createWakes(d: WakesDeps) {
  const { log, wakes: shell } = d;
  const running: Running = { current: null };
  let facts: DeviceFacts | null = null; // [UI-113] the shell's, read at the start, for the copy's header
  // settles when the wake is over, so the shell's call holds the page running until then (ADR 231)
  const run = (wake: TakenWake) =>
    shell
      ? handleWake(d, shell, running, wake).catch((e: unknown) => reportError('a background wake', e))
      : Promise.resolve();

  return {
    /** [UI-108] Whether this device has iOS's background wakes (Settings → Notifications says how they bring reminders). */
    offered: shell !== null,
    /**
     * [UI-113] ADR 232 decision 2: as the page starts, before the start's job: which build started, first in the log;
     * decision 5: *Detailed timing* as kept, applied.
     */
    logStart: (): void => {
      if (!log) return;
      log
        .started()
        .then((f) => void (facts = f))
        .catch(reportLogFailure);
      readLocal(d.localState, DETAILED_TIMING)
        .then((on) => {
          d.state.detailedTiming = on === true;
          log.detailed(d.state.detailedTiming);
        })
        .catch((e: unknown) => reportError('reading Detailed timing', e));
    },
    /** [UI-113] ADR 232 decision 5: *Detailed timing* turned on or off on this device: kept, then applied at once. */
    setDetailed: async (on: boolean): Promise<void> => {
      await writeLocal(d.localState, DETAILED_TIMING, on);
      d.state.detailedTiming = on;
      log?.detailed(on);
    },
    /** After the start: wakes from now on, and one that launched the app before the page listened; a failure to listen is logged, never stops the app (B-145). */
    start: (): void => {
      if (!shell) return;
      const failed = (e: unknown) => reportError('listening for background wakes', e);
      // the end heard first, then wakes taken: a wake called at once (one waiting as the page starts) can still be ended
      shell
        .onEnded((id) => wakeEnded(running, id))
        .catch(failed)
        .then(() => shell.onWake(run))
        .catch(failed);
    },
    /** The page goes to the background: a wake asked for (the shell logs iOS's answer). */
    hidden: (): void => {
      shell?.ask().catch((e: unknown) => reportError('asking iOS for a wake', e));
    },
    /**
     * [UI-116] What Help → Diagnostics shows: the wakes' summary (ADR 232 decision 3), in its own place, and the log
     * newest first ([UI-113]); null where no log is kept. The summary is empty without wakes in the lines (the Mac).
     */
    shown: (): { summary: string[]; lines: string[] } | null => {
      if (!log) return null;
      const entries = d.state.wakeLog ?? [];
      return {
        summary: wakeSummaryLines(entries, d.timeOf),
        lines: diagnosticLines(entries, d.timeOf).reverse(),
      };
    },
    /** [UI-116] *Clear* (`help.clearDiagnostics`), inside its command's job. */
    clear: async () => (log ? clearLog(d, log) : undefined),
    /**
     * [UI-113] *Copy*, at its click: the header (ADR 232 decision 2), then the log as shown (read when the section opened),
     * oldest first, started while the click is handled (iOS allows the clipboard only then, ADR 144), then said in turn,
     * as sync's copies are.
     */
    copy: () => {
      const entries = d.state.wakeLog ?? [];
      const header = diagnosticsHeader(d.version, facts, d.state.detailedTiming, d.timeOf(d.now()));
      const text = [header, ...wakeSummaryLines(entries, d.timeOf), ...diagnosticLines(entries, d.timeOf)].join('\n');
      return copyNow(d, text, WAKE_WORDS.copied, 'Copy the diagnostics');
    },
  };
}

/** [UI-113] What Evolu did and what the measure collected, on a device that keeps them (storage's `evoluEventsSince`, `collectTrace`). */
export interface EvoluTrace {
  eventsSince: (at: number) => readonly { at: number; name: string }[];
  /** The stages' measure, where the build records it (iOS's, ADR 224's amendment); none elsewhere (the Mac). */
  collect?: () => Promise<CollectedTrace>;
  /** [UI-113] ADR 232 decision 5: whether *Detailed timing* is on now (storage's `isDetailedTiming`). */
  detailed: () => boolean;
}

/**
 * [UI-113] ADR 223: where a log is kept (iOS, the Mac), each job that showed "Working…" written to it as it ends (a
 * listener on the measure, ADR 226), and any job of `TRACE_JOB_MS` or more; none elsewhere. ADR 224's amendment: then every
 * stage's measure over the job's span,
 * gathered from the page and Evolu's workers (a view opened, a task added, slow). A failed write is logged, as a wake's
 * progress line is.
 */
export function slowJobLogger(shell: DiagnosticLog | null, trace?: EvoluTrace): JobListener | undefined {
  if (!shell) return undefined;
  const eventsSince = trace?.eventsSince ?? (() => []);
  const collect = trace?.collect;
  const detailed = () => trace?.detailed() ?? false;
  const write = async (job: Parameters<JobListener['ended']>[0], end: number) => {
    const start = end - job.ms;
    const on = detailed(); // ADR 232 decision 5: Evolu's events and the stages only with *Detailed timing*
    const events = on ? eventsSince(start).map((e) => e.name) : []; // ADR 224 decision 1: what Evolu did during it
    await shell.log('busy', busyDetail({ ...job, events })); // at once, whatever the collection does
    if (!collect || !on) return;
    const c = await collect(); // then its stages together, never split by another write, naming their job
    const since = { job: job.name };
    const lines = stageLines(c.between(start, end), { origin: start, end, since, missing: c.missing });
    await shell.logTogether(lines.map((detail) => ({ step: 'trace' as const, detail })));
  };
  return {
    ended: (job) => {
      if (job.slow || (job.ms >= TRACE_JOB_MS && detailed())) write(job, timerNow()).catch(reportLogFailure);
    },
  };
}

/**
 * [UI-113] [CMD-33] ADR 242's amendment, decision 4: where the diagnostic log is kept, each click the watching guard would
 * have ignored, and each move painted after its cap, written to it; nowhere else.
 */
export function guardNoter(shell: DiagnosticLog | null): (note: GuardNote) => void {
  if (!shell) return () => undefined;
  return (n) =>
    void shell
      .log(
        'guarded',
        n.kind === 'caught'
          ? guardedDetail(n)
          : latePaintDetail({ afterMs: n.afterMs, capMs: CLICK_GUARD_CAP_MS, cause: n.cause }),
      )
      .catch(reportLogFailure);
}

/** [UI-113] ADR 223's amendment: where a log is kept (iOS, the Mac), each plan that changed what the OS holds, written to it. */
export function planNoter(shell: DiagnosticLog | null): ((plan: ReminderPlan) => void) | undefined {
  if (!shell) return undefined;
  return (plan) => void shell.log('plan', planDetail(plan)).catch(reportLogFailure);
}

/** [UI-113] ADR 243 decision 10: where a log is kept, the notification permission as read when it changed. */
export function permissionNoter(shell: DiagnosticLog | null): ((p: NotifyPermission) => void) | undefined {
  if (!shell) return undefined;
  return (p) => void shell.log('permission', permissionDetail(p)).catch(reportLogFailure);
}

/** [UI-113] ADR 243 decision 8: where a log is kept, what each notification's click did, written to it. */
export function clickNoter(shell: DiagnosticLog | null): ((kind: ClickKind) => void) | undefined {
  if (!shell) return undefined;
  return (kind) => void shell.log('click', clickDetail(kind)).catch(reportLogFailure);
}
