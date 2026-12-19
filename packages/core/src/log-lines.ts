// [UI-113] The diagnostic log's lines the page writes, each step paired with its detail here, once (ADR 232 decision 7's
// `LogDetail`, now a whole `LogLine`): the app names a line, never a step beside a detail, so a detail can't be written
// under another step's name. The lines that can repeat are the held writer's (`HeldLine`, `repeat-hold.ts`).
import { guardedDetail, latePaintDetail } from './guard-lines';
import { logLine, type LogDetail, type LogLine } from './log-detail';
import { stageLines, traceLines, type ResumeTrace } from './trace-lines';
import {
  accountDetail,
  clickDetail,
  linkDetail,
  permissionDetail,
  reloadedDetail,
  startTimesDetail,
  syncActionDetail,
  updateCheckDetail,
} from './session-lines';
import { stuckDetail } from './stuck-database';
import {
  busyDetail,
  failedDetail,
  planDetail,
  secondsDetail,
  shownDetail,
  syncStepDetail,
  startedDetail,
  unsyncedDetail,
  type DeviceFacts,
  type WakeStep,
} from './wake-log';

/** A line of `step` from what its detail is made of. */
const on =
  <A extends unknown[]>(step: WakeStep, detail: (...a: A) => LogDetail) =>
  (...a: A): LogLine =>
    logLine(step, detail(...a));

/** [UI-113] Every line the page writes but the held ones, by what it says. */
export const logLines = {
  /** ADR 233: the stuck database's check at a showing; the Mac's short showings in its words (ADR 243 decision 5). */
  stuck: on('stuck', stuckDetail),
  /** ADR 243 decision 11: why the app reloaded itself. */
  reloaded: on('reloaded', reloadedDetail),
  /** ADR 243 decision 7: what the Mac's update check came to. */
  update: on('update', updateCheckDetail),
  /** ADR 243 decision 4: the person turning sync on, pausing, resuming or stopping it. */
  syncAction: on('connection', syncActionDetail),
  /** [UI-108] A wake's sync up to date, in seconds. */
  synced: on('synced', secondsDetail),
  /** [UI-108] The page's age when it took the wake, in seconds. */
  heard: on('heard', secondsDetail),
  /** [UI-108] A wake's sync not up to date within its budget: what it was doing. */
  unsynced: on('unsynced', unsyncedDetail),
  /** [UI-108] A wake on a device that doesn't sync. */
  local: (): LogLine => logLine('local'),
  /** [UI-108] Sync's progress in a wake. */
  syncStep: on('sync', syncStepDetail),
  /** [UI-108] A wake's reminders planned. */
  planned: (): LogLine => logLine('planned'),
  /** [UI-108] A wake that failed, by the failure's kind. */
  failed: on('failed', failedDetail),
  /** ADR 223: a slow job. */
  busy: on('busy', busyDetail),
  /** ADR 224: a showing's trace, its lines written together. */
  trace: (t: ResumeTrace): LogLine[] => traceLines(t).map((d) => logLine('trace', d)),
  /** ADR 224's amendment: every stage of a span (a slow job's, a showing's), written with it. */
  stages: (...a: Parameters<typeof stageLines>): LogLine[] => stageLines(...a).map((d) => logLine('trace', d)),
  /** ADR 232 decision 2: the start's line, "Cinnabar build N started", with this device's facts. */
  started: (facts: DeviceFacts | null): LogLine => logLine('started', startedDetail(facts)),
  /** ADR 223's amendment: a plan that changed what the OS holds. */
  plan: on('plan', planDetail),
  /** ADR 243 decision 10: the notification permission as read when it changed. */
  permission: on('permission', permissionDetail),
  /** ADR 243 decision 8: what a notification's click did. */
  click: on('click', clickDetail),
  /** [UI-124] What opening a task's address did. */
  link: on('link', linkDetail),
  /** ADR 243 decision 6: the start's times. */
  startTimes: on('startTimes', startTimesDetail),
  /** ADR 243 decision 13: the account's size. */
  account: on('account', accountDetail),
  /** ADR 242's amendment, decision 4: a click the watching guard would have ignored. */
  guarded: on('guarded', guardedDetail),
  /** ADR 242's amendment, decision 4: a move painted after the guard's cap. */
  latePaint: on('guarded', latePaintDetail),
  /** ADR 223's second amendment: the page shown again, as its probe measured it. */
  shown: on('shown', shownDetail),
  /** ADR 224: the showing's probe never answered before the page was hidden again, in seconds. */
  unanswered: on('unanswered', secondsDetail),
} as const;
