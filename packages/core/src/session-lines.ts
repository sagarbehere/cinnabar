// [UI-113] ADR 243: the diagnostic log's lines of what happens while the app runs (errors, repairs), worded here and
// kept as written, and the count of those held back by the repeat rule (decision 2, `repeat-hold.ts`). Made from the
// code's own words, kinds, counts and a failure's type and code alone (ADR 232 decision 7).
import type { FailureKind, SyncStatus } from '@cinnabar/storage/adapter';
import type { CommandId } from './commands/args';
import { logDetail, type CodeWords, type LogDetail } from './log-detail';
import { heldLine, type HeldLine } from './repeat-hold';
import { grouped, pluralForm } from './plural';
import type { UpdateOutcome } from './updates';
import type { ClickKind, NotifyPermission } from './reminders';
import type { LinkKind } from './link-outcome';
import type { NotLive } from './task-as-read';
import { isRecord } from '@cinnabar/filter';
import { parsedJson } from './json';
import { REPAIR_KINDS, type MaintenanceReport, type RepairKind } from './maintenance';
import type { SyncShown } from './sync-status';
import { seconds, secondsText, syncAtBudget, syncFailedWords } from './wake-log';

/**
 * [UI-113] ADR 243 decision 3: an error the app reported, "task.complete (TypeError ← NotAllowedError)": where, in the
 * code's own words (a command's id, a job's name, a step), and the failure's type and code (`failureKind`); keyed for
 * the repeat rule by both (decision 2).
 */
export const errorLine = <N extends string>(where: CodeWords<N> | CommandId, kind: FailureKind): HeldLine =>
  heldLine('error', `error ${where} ${kind}`, logDetail(`${where} (${kind})`));

/** Each repair's kind as its line names it ([UI-113]): a new kind has words, or this doesn't compile. */
const REPAIR_WORDS: Record<RepairKind, string> = {
  cycles: 'parent cycles',
  keys: 'duplicate property keys',
  lifecycleMixes: 'mixed lifecycle columns',
  orphans: 'tasks left under a deleted parent',
  oldTypeValues: 'values of a property’s old type',
  instants: 'missing instants',
};

/**
 * [UI-113] ADR 243 decision 12: the lines of what `maintenance()` repaired, one a kind, "parent cycles ×1", by kind and
 * count alone (never the key or name the console's warning holds); and "Repairs didn’t settle after 5 passes" when
 * the passes ran out. None for a report of nothing repaired.
 */
export function repairLines(report: MaintenanceReport): HeldLine[] {
  const lines = REPAIR_KINDS.filter((k) => report[k].length > 0).map((k) =>
    heldLine('repaired', `repaired ${k}`, logDetail(`Repaired: ${REPAIR_WORDS[k]} ×${report[k].length}`)),
  );
  if (report.unsettledAfter === undefined) return lines;
  const unsettled = logDetail(`Repairs didn’t settle after ${report.unsettledAfter} passes`);
  return [...lines, heldLine('repaired', 'unsettled', unsettled)];
}

/** What sync's lines remember: the connection lost, or sync failed in these words, since when; null while all is well. */
export type SyncDrop = { kind: 'lost'; since: number } | { kind: 'failed'; words: string; since: number } | null;

/** [UI-113] A time as long as a drop's: "42.0 s" (as every line says seconds), "4 min", "2 h 5 min". */
export function lengthWords(ms: number): string {
  if (ms < 60_000) return seconds(ms);
  const minutes = Math.round(ms / 60_000);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * [UI-113] ADR 243 decision 4: sync's connection as the app shows it ([UI-76], `syncShown`: a lost connection counts
 * only after its grace), at each change: "Sync: the connection was lost", "Sync failed: <its short words>", and once up
 * to date again after either, "Sync: up to date again after 4 min" (from the drop's own time). Nothing while sync is
 * off or paused; the drop is forgotten then. Each line keyed for the repeat rule (decision 2).
 */
export function connectionStep(o: { drop: SyncDrop; shown: SyncShown; status: SyncStatus; now: number }): {
  drop: SyncDrop;
  line: HeldLine | null;
} {
  const { drop, status } = o;
  if (o.shown.tone === 'off' || o.shown.tone === 'paused') return { drop: null, line: null };
  if (status.state === 'lost' && o.shown.tone === 'attention') {
    if (drop?.kind === 'lost') return { drop, line: null };
    const line = heldLine('connection', 'sync lost', logDetail('Sync: the connection was lost'));
    return { drop: { kind: 'lost', since: status.since }, line };
  }
  if (status.state === 'failed') {
    const words = syncFailedWords(status);
    if (drop?.kind === 'failed' && drop.words === words) return { drop, line: null };
    const line = heldLine('connection', `sync failed ${words}`, logDetail(`Sync failed: ${words}`));
    return { drop: { kind: 'failed', words, since: drop?.since ?? o.now }, line };
  }
  if (status.state === 'synced' && drop) {
    const after = lengthWords(Math.max(0, o.now - drop.since));
    const line = heldLine('connection', 'sync again', logDetail(`Sync: up to date again after ${after}`));
    return { drop: null, line };
  }
  return { drop, line: null };
}

/** [UI-113] ADR 243 decision 6: how long after the start sync has to be up to date before its line says it isn't. */
export const START_SYNC_BUDGET_MS = 30_000;

/**
 * [UI-113] ADR 243 decision 6: sync after a start, judged by the clock (`ms`, since the page loaded): "Sync: up to date
 * 2.3 s after the start" when first up to date, or "Sync: not up to date 30 s after the start: still syncing" once its
 * budget has passed without; `done` with no line for a device that doesn't sync or is paused; neither while it waits.
 */
export function startSyncLine(o: { shown: SyncShown; status: SyncStatus; ms: number }): {
  done: boolean;
  line: HeldLine | null;
} {
  if (o.shown.tone === 'off' || o.shown.tone === 'paused') return { done: true, line: null };
  const start = (words: string) => heldLine('connection', 'sync start', logDetail(words));
  if (o.status.state === 'synced')
    return { done: true, line: start(`Sync: up to date ${seconds(o.ms)} after the start`) };
  if (o.ms < START_SYNC_BUDGET_MS) return { done: false, line: null };
  const budget = secondsText(START_SYNC_BUDGET_MS / 1000);
  return { done: true, line: start(`Sync: not up to date ${budget} after the start: ${syncAtBudget(o.status)}`) };
}

/** [UI-113] ADR 243 decision 6: the start's times, from the page's load (`performance.now()`), and when it was drawn. */
export interface StartTimes {
  readyMs: number;
  storageMs: number;
  firstLoadMs: number;
  /** When the page was first drawn after the start, or null when it wasn't shown throughout (a launch for a wake). */
  drawnMs: number | null;
}

/** [UI-113] "Start: ready 1.2 s after the page loaded (the storage 0.4 s, the first load 0.6 s); drawn at 1.3 s". */
export const startTimesDetail = (t: StartTimes): LogDetail =>
  logDetail(
    `Start: ready ${seconds(t.readyMs)} after the page loaded (the storage ${seconds(t.storageMs)}, the first load ${seconds(t.firstLoadMs)}); ${t.drawnMs === null ? 'started hidden' : `drawn at ${seconds(t.drawnMs)}`}`,
  );

/** [UI-113] ADR 243 decision 13: "Account: 1,234 tasks (56 done), 12 views", counted by `accountSize`. */
export const accountDetail = (a: { tasks: number; done: number; views: number }): LogDetail =>
  logDetail(
    `Account: ${grouped(a.tasks)} ${pluralForm(a.tasks, 'task', 'tasks')} (${grouped(a.done)} done), ${grouped(a.views)} ${pluralForm(a.views, 'view', 'views')}`,
  );

/** [UI-113] ADR 243 decision 4: what the person did to sync on this device, as its line says it. */
const SYNC_ACTIONS = {
  on: 'Sync: turned on',
  paused: 'Sync: paused',
  resumed: 'Sync: resumed',
  stopped: 'Sync: stopped',
} as const;
export type SyncAction = keyof typeof SYNC_ACTIONS;

/** [UI-113] The person's turning sync on, pausing, resuming or stopping it, from the command that does it. */
export const syncActionDetail = (action: SyncAction): LogDetail => logDetail(SYNC_ACTIONS[action]);

/**
 * [UI-113] ADR 243 decision 7: "Looked for a new version: 0.10.0 is out", "…: this is the latest", "…: the answer
 * didn’t read as a version", or "Looking for a new version failed: <kind>"; never the answer's text.
 */
export function updateCheckDetail(o: UpdateOutcome): LogDetail {
  const looked = 'Looked for a new version';
  switch (o.kind) {
    case 'newer':
      return logDetail(`${looked}: ${o.version} is out`);
    case 'latest':
      return logDetail(`${looked}: this is the latest`);
    case 'unreadable':
      return logDetail(`${looked}: the answer didn’t read as a version`);
    case 'failed':
      return logDetail(`Looking for a new version failed: ${o.failure}`);
  }
}

/** [UI-113] A task opened from outside that isn't live, in a line's words: a click's and a link's alike (`readTaskWhere`). */
const NOT_LIVE_LINE_WORDS: Record<NotLive, string> = {
  trash: 'its task was in the Trash',
  gone: 'its task wasn’t on this device',
};

/** [UI-113] ADR 243 decision 8: each click's kind in words (`ClickKind`, core's `clickOutcome`); never a title nor an id. */
const CLICK_LINE_WORDS: Record<ClickKind, string> = {
  'task-today': 'its task opened in Today',
  'task-list': 'its task opened in another list',
  'occurrence-done': 'its task opened; its occurrence was done since',
  ...NOT_LIVE_LINE_WORDS,
  done: 'its task was done',
  today: 'Today opened at its top',
  'today-editor': 'Today’s view editor opened (Today needs repair)',
  'no-today': 'nothing opened (no Today)',
  unread: 'nothing opened (its data didn’t read)',
  'not-ready': 'nothing opened (the app wasn’t ready)',
};

/** [UI-110] [UI-113] "A notification clicked: its task opened in Today". */
export const clickDetail = (kind: ClickKind): LogDetail =>
  logDetail(`A notification clicked: ${CLICK_LINE_WORDS[kind]}`);

/** [UI-113] Each kind in words; never a title nor an id. */
const LINK_LINE_WORDS: Record<LinkKind, string> = {
  task: 'its task opened',
  ...NOT_LIVE_LINE_WORDS,
  unread: 'nothing opened (not a task’s address)',
  'not-ready': 'nothing opened (the app wasn’t ready)',
};

/** [UI-124] [UI-113] "A task’s address opened: its task opened". */
export const linkDetail = (kind: LinkKind): LogDetail => logDetail(`A task’s address opened: ${LINK_LINE_WORDS[kind]}`);

/** [UI-113] ADR 243 decision 9: why the app reloaded itself, each caller's own, in the words of its line. */
const RELOAD_WORDS = {
  erase: 'this device’s data erased',
  join: 'another account joined',
  'followed-other-window': 'following another window’s erase or join',
  'person-reload': 'Reload pressed on a message',
  'start-again': 'a start that failed while hidden, tried again',
  'stuck-checked': 'a stuck database (ADR 233)',
  update: 'a new version',
} as const;
export type ReloadReason = keyof typeof RELOAD_WORDS;

/** A reload's mark this old or older, read by a start, is no reload of this page's (a mark left by a crash). */
export const RELOAD_MARK_MS = 10_000;

/** [UI-113] What a reload leaves for the next start: its reason and when, as text the page keeps for its session. */
export const reloadMark = (why: ReloadReason, at: number): string => JSON.stringify({ why, at });

/** The reason a mark holds, when it reads and is younger than `RELOAD_MARK_MS` at `now`; null otherwise (lesson 6). */
export function readReloadMark(text: string | null, now: number): ReloadReason | null {
  const v: unknown = text === null ? null : parsedJson(text)?.value;
  if (!isRecord(v) || typeof v.why !== 'string' || !Object.hasOwn(RELOAD_WORDS, v.why)) return null;
  if (typeof v.at !== 'number' || now - v.at >= RELOAD_MARK_MS || now < v.at) return null;
  return v.why as ReloadReason;
}

/** [UI-113] ADR 243 decision 9: "Reloaded: a new version", written by the start after the reload. */
export const reloadedDetail = (why: ReloadReason): LogDetail => logDetail(`Reloaded: ${RELOAD_WORDS[why]}`);

/** [UI-113] ADR 243 decision 10: the notification permission as the app reads it, in its line's words. */
const PERMISSION_WORDS: Record<NotifyPermission, string> = {
  granted: 'allowed',
  denied: 'not allowed',
  prompt: 'not asked yet',
};

/** [UI-113] "Notifications: allowed", written when it differs from the last one written this page. */
export const permissionDetail = (p: NotifyPermission): LogDetail => logDetail(`Notifications: ${PERMISSION_WORDS[p]}`);
