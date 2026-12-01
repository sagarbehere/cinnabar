// [UI-113] The wake log (ADR 208's amendment): what this device's background wakes did, one entry per step, each layer
// writing its own, kept on this device by the shell as JSON lines; and the slow jobs' lines (ADR 223), which the same log
// keeps. Its words, its tolerant reader, and Q133's line.
import { isRecord, ordinal } from '@cinnabar/filter';
import { APP_DISPLAY_NAME } from './app-info';
import type { FailureKind, SyncStatus } from '@cinnabar/storage/adapter';
import { instantMs } from './clock';
import { localValue } from './local-value';
import type { NativeOs } from './native-os';
import { logDetail, type LogDetail } from './log-detail';
import { parsedJson } from './json';
import { problemWords } from './sync-status';
import { heldWords } from './repeat-hold';
import { plural } from './plural';
import { isMorning, PLANNED_DAYS, type ReminderPlan } from './reminders';

/**
 * The steps of a wake: the shell's (`asked`, `refused`, `woken`, `done`, `expired`, `ended`, `failed`, `unreached`) or the page's (the rest).
 * The shell writes its own as literals; `tests/integration/wake-log-shell.test.ts` holds them to this list (R-493).
 */
export const WAKE_STEPS = [
  'asked',
  'refused',
  'woken',
  'heard',
  'sync',
  'synced',
  'unsynced',
  'local',
  'planned',
  'done',
  'expired',
  'ended',
  'failed',
  'unreached',
  'busy',
  'plan',
  'shown',
  'trace',
  'started',
  'joined',
  'paused',
  'unanswered',
  'stuck',
  'guarded',
  'error',
  'repaired',
  'connection',
  'startTimes',
  'account',
  'update',
  'click',
  'reloaded',
  'permission',
  'terminated',
] as const;
export type WakeStep = (typeof WAKE_STEPS)[number];

export interface WakeEntry {
  /** Milliseconds since the epoch. */
  at: number;
  step: WakeStep;
  /**
   * `asked`: the kind of wake (ADR 231); `refused`: the kind, `;`, the reason; `woken`: the kind, `;`, the time iOS gave
   * the app (`WAKE_KINDS`); `synced`: the seconds it took; `failed`: the reason; `heard`: the page's age in seconds when it took the
   * wake (`wakeLines` reads it beside the shell's `woken`); `unsynced`: what sync was doing then (`syncAtBudget`); `sync`: sync's
   * words with the seconds since the page took the wake (`syncStepDetail`); `expired`: the seconds since iOS woke the app;
   * `busy`: a slow job's line after "Busy" (`busyDetail`), in a wake or not (ADR 223); `shown`: the page shown again, as
   * its probe of the database measured it (`shownDetail`, ADR 223's second amendment).
   */
  detail?: string;
}

/**
 * [UI-113] ADR 243 decision 11: the shell's detail of a `terminated` line when its page's process ended again within a
 * minute of its last reload, so it didn't reload (`diagnostic_log.rs`, held to this by `wake-log-shell.test.ts`).
 */
export const TERMINATED_AGAIN = 'again';

/** At most this many entries are kept and shown (the shell trims the file to it: its `LOG_LIMIT`, held to this by the same test). */
export const WAKE_LOG_LIMIT = 1000; // ADR 232 decision 2: about two weeks on the owner's phone, traces and slow jobs among them

/** [UI-108] How long a wake waits for sync before it plans with what it has, within iOS's 30 seconds. */
export const WAKE_SYNC_BUDGET_MS = 20_000;

/**
 * [UI-108] ADR 208 decision 15: a wake the page hasn't finished this long after iOS woke the app is ended by the shell, which
 * runs for the whole wake while iOS may freeze the page within about a second; short of iOS's 30 s or so, so the app ends
 * it before iOS has to. The shell's `END_SECONDS` is held to it by `tests/integration/wake-log-shell.test.ts`. [UI-113] A
 * wait that finds this much time gone since iOS woke the app, by the clock, was frozen past the wake's end: it writes
 * nothing in the wake's name.
 */
export const WAKE_END_MS = 27_000;

/**
 * [UI-108] ADR 231: the kinds of wake the app asks iOS for, as the shell writes them first in an `asked`, `refused` or
 * `woken` detail, before a `;` (its `Kind::word`, held to this by `tests/integration/wake-log-shell.test.ts`).
 */
export const WAKE_KINDS = ['refresh', 'processing'] as const;
const KIND_SEPARATOR = ';';

/** A detail's kind and the rest, when it starts with one (a line written before ADR 231 has none). */
export function kindOf(detail: string): { kind: string | null; rest: string } {
  const at = detail.indexOf(KIND_SEPARATOR);
  const head = at < 0 ? detail : detail.slice(0, at);
  if (!(WAKE_KINDS as readonly string[]).includes(head)) return { kind: null, rest: detail };
  return { kind: head, rest: at < 0 ? '' : detail.slice(at + 1) };
}

/** [UI-113] ADR 231 decision 2: the time iOS gave the app, as the shell read it: seconds, `unlimited` or `unknown`. */
function timeGiven(rest: string): string {
  if (rest === 'unlimited') return 'unlimited';
  return rest === '' || rest === 'unknown' ? 'time unknown' : `${secondsText(rest)} to run`;
}

const STEPS: Record<WakeStep, (detail: string) => string> = {
  asked: (d) => `Asked iOS for a background wake${d ? ` (${d})` : ''}`,
  refused: (d) => {
    const { kind, rest } = kindOf(d);
    return `iOS refused a background wake${kind ? ` (${kind})` : ''}: ${rest}`;
  },
  woken: (d) => {
    const { kind, rest } = kindOf(d);
    return `iOS woke ${APP_DISPLAY_NAME} in the background${kind ? ` (${kind}; ${timeGiven(rest)})` : ''}`;
  },
  heard: () => 'The app took the wake',
  sync: (d) => syncLine(d),
  synced: (d) => `Up to date with the relay after ${secondsText(d)}`,
  unsynced: (d) => `Not up to date after ${secondsText(WAKE_SYNC_BUDGET_MS / 1000)}${d ? `: ${d}` : ''}`,
  local: () => 'Not syncing, so nothing to wait for',
  planned: () => 'Reminders planned',
  done: () => 'Told iOS the wake is done',
  expired: (d) =>
    d ? `iOS ended the wake after ${secondsText(d)}, before it was done` : 'iOS ended the wake before it was done',
  ended: () => `The app didn’t finish the wake in ${secondsText(WAKE_END_MS / 1000)}; ${APP_DISPLAY_NAME} ended it`,
  failed: (d) => `The wake failed: ${d}`,
  unreached: (d) => `The wake’s call into the page failed: ${d}; it is made again when the page asks`, // ADR 231: the wake goes on
  busy: (d) => `Busy ${d}`,
  plan: () => 'Planned reminders', // worded with the next summary's time by `planWords`
  shown: (d) => `Shown again: the database answered after ${d}`,
  trace: (d) => d, // worded as written (`traceLines`)
  started: (d) => `${APP_DISPLAY_NAME} ${d ? `build ${d} ` : ''}started`, // ADR 232 decision 2: each page start
  joined: (d) => {
    const { kind } = kindOf(d);
    return `iOS woke ${APP_DISPLAY_NAME} again${kind ? ` (${kind})` : ''} while a wake ran: it joined that wake`; // ADR 232 decision 3
  },
  unanswered: (d) => `Shown again: the database hadn’t answered after ${secondsText(d)} when the page was hidden again`, // ADR 232 decision 4
  stuck: (d) => d, // ADR 233 decision 3: worded as written (`stuckDetail`)
  guarded: (d) => d, // ADR 242's amendment, decision 4: worded as written (`guardedDetail`, `latePaintDetail`)
  error: (d) => `Error: ${d}`, // ADR 243 decision 3 (`errorLine`)
  repaired: (d) => d, // ADR 243 decision 12: worded as written (`repairLines`)
  connection: (d) => d, // ADR 243 decisions 4 and 6: worded as written (`connectionStep`, `startSyncLine`)
  startTimes: (d) => d, // ADR 243 decision 6 (`startTimesDetail`)
  account: (d) => d, // ADR 243 decision 13 (`accountDetail`)
  update: (d) => d, // ADR 243 decision 7 (`updateCheckDetail`)
  click: (d) => d, // ADR 243 decision 8 (`clickDetail`)
  reloaded: (d) => d, // ADR 243 decision 9 (`reloadedDetail`)
  permission: (d) => d, // ADR 243 decision 10 (`permissionDetail`)
  terminated: (d) =>
    // ADR 243 decision 11: the shell's, as WebKit ends the page's process
    d === TERMINATED_AGAIN
      ? 'The system ended the page’s process again within a minute; not reloading'
      : 'The system ended the page’s process; reloading',
  paused: (d) => (d ? `The page last ran at ${secondsText(d)} in the wake` : 'The page didn’t run in the wake'), // the shell's, as iOS or it ended one
};

/**
 * [UI-113] ADR 223's amendment: a plan that changed what the OS holds, as its `plan` entry keeps it: timed reminders,
 * summaries (Today's notices among them), the next one's instant, and `off` while this device's switch is (ADR 225).
 */
export function planDetail(plan: ReminderPlan): LogDetail {
  const summaries = plan.reminders.filter(isMorning);
  const off = plan.morningOff ? [MORNING_OFF] : [];
  return logDetail(
    [plan.reminders.length - summaries.length, summaries.length, summaries[0]?.at ?? '', ...off].join(SYNC_SEPARATOR),
  );
}
const MORNING_OFF = 'off';

/**
 * [UI-113] "Planned 12 reminders and 2 morning summaries, the next at Tue 09:00", or "Planned 12 reminders; no morning
 * summary in the next 7 days": so a summary that never comes shows whether it was ever planned (the owner, 2026-11-23);
 * "Planned 12 reminders; morning summary off on this device" (ADR 225 decision 6).
 */
function planWords(detail: string, timeOf: (at: number) => string): string {
  const [timed = '', count = '', next = '', off = ''] = detail.split(SYNC_SEPARATOR);
  const reminders = plural(Number(timed), 'reminder', 'reminders');
  if (off === MORNING_OFF) return `Planned ${reminders}; morning summary off on this device`;
  const n = Number(count);
  if (!Number.isFinite(n) || !next) return `Planned ${reminders}; no morning summary in the next ${PLANNED_DAYS} days`;
  return `Planned ${reminders} and ${plural(n, 'morning summary', 'morning summaries')}, the next at ${timeOf(instantMs(next))}`;
}

/** ADR 223: a step shorter than this isn't named in a slow job's line; at most `BUSY_STEPS` are, slowest first. */
const BUSY_STEP_MS = 100;
const BUSY_STEPS = 5;

/** [UI-113] ADR 223: a job that showed "Working…": its name, its time, how much of it the app was hidden, what it waited on. */
export interface BusyJob {
  name: string;
  ms: number;
  hiddenMs: number;
  steps: ReadonlyMap<string, { ms: number; count: number }>;
  /** ADR 224 decision 1: what Evolu logged during the job, in order (none where its events aren't kept). */
  events?: readonly string[];
}

/** Evolu's events, each once in the order it first came, with its count when more than one. */
function eventCounts(events: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const e of events) counts.set(e, (counts.get(e) ?? 0) + 1);
  return [...counts].map(([name, n]) => counted(name, n)).join(', ');
}

/**
 * [UI-113] ADR 223 and its amendment: a slow job as its `busy` entry keeps it: "4.2 s: The minute (the outline 2.1 s, the
 * database 1.9 s ×14)", the five slowest of what it waited on (a tenth of a second or more), each with its count when
 * more than one; "1288.9 s, 1280.2 s of it hidden: …" when the app was hidden during it, as iOS freezes it then.
 */
export function busyDetail(job: BusyJob): LogDetail {
  const named = [...job.steps]
    .filter(([, took]) => took.ms >= BUSY_STEP_MS)
    .sort((a, b) => b[1].ms - a[1].ms || ordinal(a[0], b[0]))
    .slice(0, BUSY_STEPS)
    .map(([label, took]) => counted(`${label} ${seconds(took.ms)}`, took.count));
  const hidden = job.hiddenMs >= BUSY_STEP_MS ? `, ${seconds(job.hiddenMs)} of it hidden` : '';
  const evolu = job.events?.length ? evoluMeanwhile(job.events) : ''; // none kept: no clause
  return logDetail(`${seconds(job.ms)}${hidden}: ${job.name}${named.length ? ` (${named.join(', ')})` : ''}${evolu}`);
}

/**
 * [UI-113] ADR 223's second amendment: the page shown again, as a probe of the database measured it: how long its answer
 * took (`answeredMs`), how long the database worker took to run it (`ranMs`, by the worker's clock), the longest the page
 * itself was paused meanwhile (`pausedMs`), and what Evolu did meanwhile, in order (`events`).
 */
export interface ShownProbe {
  answeredMs: number;
  ranMs: number;
  pausedMs: number;
  events: readonly string[];
}

/**
 * ADR 223's second amendment: a probe answered sooner than this isn't written: nothing waited. ADR 224's amendment: low
 * enough that a delay a person notices, short of a second, is traced too.
 */
export const SHOWN_PROBE_MS = 300;

/** [UI-113] ADR 232 decision 4: with *Detailed timing* off, the probe's line is written from this: a second or more. */
export const SHOWN_ALWAYS_MS = 1_000;

/**
 * ADR 224's amendment: with *Detailed timing* on, a job this long or longer is written, "Working…" shown or not, with its
 * stages' lines in the iOS build (the Mac's records none).
 */
export const TRACE_JOB_MS = 400;

/**
 * [UI-113] A `shown` entry's detail: "5.1 s (run after 5.0 s; the page paused 0.0 s at most); Evolu meanwhile:
 * transportClose, transportOpen, requestApplySyncMessage ×3", each of Evolu's events once, in the order it first came,
 * with its count when more than one; "Evolu logged nothing meanwhile" when it didn't; no Evolu clause when its events
 * aren't kept (`evolu`: *Detailed timing* off, ADR 232 decision 5).
 */
export function shownDetail(p: ShownProbe & { evolu: boolean }): LogDetail {
  const evolu = p.evolu ? evoluMeanwhile(p.events) : '';
  return logDetail(
    `${seconds(p.answeredMs)} (run after ${seconds(p.ranMs)}; the page paused ${seconds(p.pausedMs)} at most)${evolu}`,
  );
}

/** [UI-113] Evolu's events during a measured wait, as a line's last clause: each once, in order, with its count. */
export const evoluMeanwhile = (events: readonly string[]): string =>
  events.length ? `; Evolu meanwhile: ${eventCounts(events)}` : '; Evolu logged nothing meanwhile';

/** [UI-113] A `sync` entry's detail: sync's words and the seconds since the wake began, as `syncStepDetail` writes them. */
const SYNC_SEPARATOR = '\t';

/** [UI-113] ADR 208's second amendment: a change of sync's status during a wake, kept as its words (`syncAtBudget`) and its time. */
export const syncStepDetail = (status: SyncStatus | null, ms: number): LogDetail =>
  logDetail(`${syncSeconds(ms)}${SYNC_SEPARATOR}${syncAtBudget(status)}`);

/** [UI-113] A detail of seconds, one decimal (`synced`, `heard`, `unanswered`, as `syncSeconds` words them). */
export const secondsDetail = (ms: number): LogDetail => logDetail(syncSeconds(ms));

/** [UI-113] `unsynced`'s detail: what sync was doing when the wake's budget ran out (`syncAtBudget`). */
export const unsyncedDetail = (status: SyncStatus | null): LogDetail => logDetail(syncAtBudget(status));

/** [UI-113] ADR 232 decision 7: `failed`'s detail, a failure's type and code alone (storage's `failureKind`). */
export const failedDetail = (kind: FailureKind): LogDetail => logDetail(kind);

/** A build number as iOS knows it: digits, perhaps dotted. */
const BUILD_NUMBER = /^\d+(\.\d+)*$/;

/** [UI-113] ADR 232 decision 2: `started`'s detail, the build that started, from the shell's facts; none without a number. */
export const startedDetail = (facts: DeviceFacts | null): LogDetail | undefined =>
  facts?.build && BUILD_NUMBER.test(facts.build) ? logDetail(facts.build) : undefined;

/** "Sync: still syncing, at 2.1 s"; a detail without its seconds (another writer's) reads as its words alone. */
function syncLine(detail: string): string {
  const at = detail.indexOf(SYNC_SEPARATOR);
  if (at === -1) return `Sync: ${detail}`;
  return `Sync: ${detail.slice(at + 1)}, at ${secondsText(detail.slice(0, at))}`;
}

const isStep = (v: unknown): v is WakeStep => typeof v === 'string' && Object.hasOwn(STEPS, v);

/** The kept log (the shell's JSON lines, `{ at, step, detail? }`), oldest first: a line that isn't an entry is passed over (lesson 6), and only the last `WAKE_LOG_LIMIT` count. */
export function readWakeLog(text: string): WakeEntry[] {
  const entries = text.split('\n').flatMap((line): WakeEntry[] => {
    const v = parsedJson(line)?.value;
    if (!isRecord(v) || typeof v.at !== 'number' || !Number.isFinite(v.at) || !isStep(v.step)) return [];
    return [{ at: v.at, step: v.step, ...(typeof v.detail === 'string' ? { detail: v.detail } : {}) }];
  });
  return entries.slice(-WAKE_LOG_LIMIT);
}

/** A `heard` this long after the shell's `woken` belongs to it; an older `woken` is another wake's. */
const SAME_WAKE_MS = 60_000;

/**
 * [UI-113] Whether the page had to load for the wake its `heard` entry took (younger than the time since iOS woke the
 * app at `wokenAt`) or was already loaded: what the page saw, not whether iOS started the process (a page reloaded after
 * a wake reads as loading). Both times are the shell's. Null when the entry doesn't say, or belongs to no wake.
 */
export function loadedFirst(entry: WakeEntry, wokenAt: number | null): boolean | null {
  const age = Number(entry.detail);
  if (wokenAt === null || entry.detail === undefined || !Number.isFinite(age)) return null;
  if (entry.at - wokenAt > SAME_WAKE_MS) return null;
  return age * 1000 <= entry.at - wokenAt;
}

/** [UI-113] The app taking a wake, measured rather than guessed: how long after iOS woke it, and whether it loaded first. */
function heardWords(entry: WakeEntry, wokenAt: number | null): string {
  const loaded = loadedFirst(entry, wokenAt);
  if (loaded === null || wokenAt === null) return STEPS.heard('');
  const how = loaded ? 'it had to load first' : 'it was already loaded';
  return `The app took the wake after ${seconds(entry.at - wokenAt)}; ${how}`;
}

/** ADR 243 decision 2: the steps whose lines can repeat, so may end with a count held back (`heldDetail`). */
const HELD_STEPS: ReadonlySet<WakeStep> = new Set<WakeStep>(['error', 'repaired', 'connection']);

/** A line that can repeat, in words, with what was held back of it after (`heldWords`). */
function withHeld(step: WakeStep, detail: string, timeOf: (at: number) => string): string {
  const { line, held } = heldWords(detail, timeOf);
  return `${STEPS[step](line)}${held}`;
}

/**
 * [UI-113] The log's entries in words, oldest first (*Diagnostics* shows them through `diagnosticLines`), each entry's
 * time in the app's words (`timeOf`, the sync status's).
 */
export function wakeLines(entries: readonly WakeEntry[], timeOf: (at: number) => string): string[] {
  let wokenAt: number | null = null;
  return entries.map((entry) => {
    if (entry.step === 'woken') wokenAt = entry.at;
    const near = wokenAt !== null && entry.at - wokenAt <= SAME_WAKE_MS ? wokenAt : null;
    const words =
      entry.step === 'heard'
        ? heardWords(entry, near)
        : entry.step === 'plan' && entry.detail !== undefined
          ? planWords(entry.detail, timeOf)
          : HELD_STEPS.has(entry.step)
            ? withHeld(entry.step, entry.detail ?? '', timeOf)
            : STEPS[entry.step](entry.detail ?? '');
    return `${timeOf(entry.at)} · ${words}`;
  });
}

/** [UI-108] A wake's wait is done once sync says it is up to date since the wait began (`since`, the device's clock). */
export const wakeSynced = (status: SyncStatus, since: number): boolean =>
  status.state === 'synced' && status.upToDateSince >= since;

/** [UI-108] Whether iOS has ended the wake by now: `WAKE_END_MS` from its waking, by the clock (a timer frozen with the app proves nothing). */
export const wakeOverAt = (now: number, woken: number): boolean => now - woken >= WAKE_END_MS;

/**
 * [UI-113] What sync was doing when a wake's budget ran out, for `unsynced`'s line: so a slow wake says whether it never
 * reached the relay, was still exchanging, or was reached but brought nothing since the wake began (`since`).
 */
export function syncAtBudget(status: SyncStatus | null): string {
  if (status === null) return 'not connected yet';
  switch (status.state) {
    case 'none':
      return 'not connected yet';
    case 'syncing':
      return 'still syncing';
    case 'skipped':
      return 'still syncing, one change skipped';
    case 'synced':
      // Up to date since the wake ends the wait before the budget does, so only an older round reaches here.
      return 'connected, but no exchange since the wake';
    case 'lost':
      return 'the connection was lost';
    case 'failed':
      return `sync failed: ${syncFailedWords(status)}`;
  }
}

/** [UI-113] A failed sync's cause in a line: the status's short words ([UI-76]), or the error's type for any other. */
export const syncFailedWords = (status: Extract<SyncStatus, { state: 'failed' }>): string =>
  status.problem === 'other' ? status.detail : problemWords(status.problem, status.detail).short;

/** [UI-108] The seconds a sync took, as `synced` keeps them: one decimal. */
export const syncSeconds = (ms: number): string => (Math.round(ms / 100) / 10).toFixed(1);

/** [UI-113] Seconds already written as a number ("5.1", a detail's) with their unit, the two never apart: "5.1 s". */
export const secondsText = (seconds: string | number): string => `${seconds}\u00a0s`;

/** [UI-113] A time in milliseconds as every line of the log says it: "5.1 s". */
export const seconds = (ms: number): string => secondsText(syncSeconds(ms));

/** [UI-113] A long time, a hide's, to the whole second, as ADR 233's line says it: "351 s". */
export const wholeSeconds = (ms: number): string => secondsText(Math.round(ms / 1000));

/** [UI-113] A thing and how many times it came: "x ×3", or "x" alone once. */
const counted = (text: string, n: number): string => (n > 1 ? `${text} ×${n}` : text);

export const WAKE_WORDS = {
  /** [UI-106] Q133, D173. */
  line: `Reminders added on other devices reach this device when iOS lets ${APP_DISPLAY_NAME} refresh in the background, or when you open it.`,
  heading: 'Diagnostics',
  /** [UI-116] ADR 232 decision 8: under the page's heading. */
  privacy: `These lines stay on this device. They say when ${APP_DISPLAY_NAME} did what and how long it took, never what your tasks, views or settings say. Copy them only to send them to support.`,
  /** [UI-116] The wakes' summary's place, and the lines' (ADR 232 decision 3). */
  summary: 'Summary',
  log: 'Log, newest first',
  none: 'Nothing logged yet.',
  copied: 'Diagnostics copied.',
  cleared: 'Diagnostics cleared.',
  /** ADR 232 decision 5. */
  detailed: 'Detailed timing',
  detailedNote: 'Also times each step after an unlock and in each slow job. Leave it off unless support asks for it.',
} as const;

/** [UI-113] ADR 232 decision 2: what the shell says of this device and build (its `device_facts`). */
export interface DeviceFacts {
  /** The system the shell runs on (ADR 242's amendment decision 5: the Mac keeps the log too). */
  os: NativeOs;
  /** The build number the system knows the app by; null when the build set none (a development build). */
  build: string | null;
  /** The system's version as Foundation words it: "Version 27.2.1 (Build 24B156)". */
  system: string;
  /** The hardware's model identifier ("iPhone18,2"), or why it couldn't be read. */
  model: string;
}

/**
 * [UI-113] The shell's facts, as it sends them: null when they don't read (another shell's, or none). A build number the
 * same as the version (`CFBundleVersion` left at it, as a development build is) is no number of its own: none. Its
 * system is `ios` or `macos`: the page and the shell are built together, so the shell always says which.
 */
export function readDeviceFacts(v: unknown): DeviceFacts | null {
  if (!isRecord(v) || typeof v.system !== 'string' || typeof v.model !== 'string') return null;
  if (v.build != null && typeof v.build !== 'string') return null;
  if (v.version != null && typeof v.version !== 'string') return null;
  if (v.os !== 'ios' && v.os !== 'macos') return null;
  const build = typeof v.build === 'string' && v.build !== v.version ? v.build : null;
  return { os: v.os === 'macos' ? 'macOS' : 'iOS', build, system: v.system, model: v.model };
}

/** "Version 27.2.1 (Build 24B156)" as the header says it, "iOS 27.2.1 (24B156)" (or "macOS …"); another form as it came. */
function systemWords(os: NativeOs, system: string): string {
  const m = /^Version ([\d.]+) \(Build (\w+)\)$/.exec(system);
  return m ? `${os} ${m[1]} (${m[2]})` : `${os} ${system}`;
}

/**
 * [UI-113] ADR 232 decision 2, amended by ADR 235 decision 3: the copy's first line, above the log's: which build this is
 * as Help → About says it ([UI-82], its version, build number and hash), the system, the model, *Detailed timing* and when
 * it was copied: "Cinnabar Version 0.1.0 · Build 2240 (4a56da2) · iOS 27.2.1 (24B156) · iPhone18,2 · Detailed timing off
 * · copied 25 Nov 10:12". Without the shell's facts, the version, the switch and the time.
 */
export function diagnosticsHeader(
  version: string,
  facts: DeviceFacts | null,
  detailed: boolean,
  copied: string,
): string {
  const timing = `Detailed timing ${detailed ? 'on' : 'off'}`; // ADR 232 decision 5
  if (!facts) return `${APP_DISPLAY_NAME} ${version} · ${timing} · copied ${copied}`;
  return `${APP_DISPLAY_NAME} ${version} · ${systemWords(facts.os, facts.system)} · ${facts.model} · ${timing} · copied ${copied}`;
}

/**
 * [UI-113] ADR 232 decision 5: *Detailed timing*, this device's switch, off until turned on: the unlock trace, each
 * request's stages and Evolu's events, which cost a little on every unlock and every job.
 */
export const DETAILED_TIMING = localValue<boolean>('detailedTiming', 'device', (v) =>
  typeof v === 'boolean' ? v : undefined,
);
