// [UI-113] The wake log (ADR 208's amendment): what this device's background wakes did, one entry per step, each layer
// writing its own, kept on this device by the shell as JSON lines; and the slow jobs' lines (ADR 223), which the same log
// keeps. Its words, its tolerant reader, and Q133's line.
import { isRecord, ordinal } from '@cinnabar/filter';
import { APP_DISPLAY_NAME } from './app-info';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import { instantMs } from './clock';
import { parsedJson } from './json';
import { problemWords } from './sync-status';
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

/** At most this many entries are kept and shown (the shell trims the file to it: its `LOG_LIMIT`, held to this by the same test). */
export const WAKE_LOG_LIMIT = 200; // ADR 223: room for the busy lines beside a week's wakes (review F4 of 694b478)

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
function kindOf(detail: string): { kind: string | null; rest: string } {
  const at = detail.indexOf(KIND_SEPARATOR);
  const head = at < 0 ? detail : detail.slice(0, at);
  if (!(WAKE_KINDS as readonly string[]).includes(head)) return { kind: null, rest: detail };
  return { kind: head, rest: at < 0 ? '' : detail.slice(at + 1) };
}

/** [UI-113] ADR 231 decision 2: the time iOS gave the app, as the shell read it: seconds, `unlimited` or `unknown`. */
function timeGiven(rest: string): string {
  if (rest === 'unlimited') return 'unlimited';
  return rest === '' || rest === 'unknown' ? 'time unknown' : `${rest}\u00a0s to run`;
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
  synced: (d) => `Up to date with the relay after ${d}\u00a0s`, // a number and its unit never apart
  unsynced: (d) => `Not up to date after ${WAKE_SYNC_BUDGET_MS / 1000}\u00a0s${d ? `: ${d}` : ''}`,
  local: () => 'Not syncing, so nothing to wait for',
  planned: () => 'Reminders planned',
  done: () => 'Told iOS the wake is done',
  expired: (d) =>
    d ? `iOS ended the wake after ${d}\u00a0s, before it was done` : 'iOS ended the wake before it was done',
  ended: () => `The app didn’t finish the wake in ${WAKE_END_MS / 1000}\u00a0s; ${APP_DISPLAY_NAME} ended it`,
  failed: (d) => `The wake failed: ${d}`,
  unreached: (d) => `The wake’s call into the page failed: ${d}; it is made again when the page asks`, // ADR 231: the wake goes on
  busy: (d) => `Busy ${d}`,
  plan: () => 'Planned reminders', // worded with the next summary's time by `planWords`
  shown: (d) => `Shown again: the database answered after ${d}`,
  trace: (d) => d, // worded as written (`traceLines`)
};

/**
 * [UI-113] ADR 223's amendment: a plan that changed what the OS holds, as its `plan` entry keeps it: timed reminders,
 * summaries (Today's notices among them), the next one's instant, and `off` while this device's switch is (ADR 225).
 */
export function planDetail(plan: ReminderPlan): string {
  const summaries = plan.reminders.filter(isMorning);
  const off = plan.morningOff ? [MORNING_OFF] : [];
  return [plan.reminders.length - summaries.length, summaries.length, summaries[0]?.at ?? '', ...off].join(
    SYNC_SEPARATOR,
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
  return [...counts].map(([name, n]) => (n > 1 ? `${name} ×${n}` : name)).join(', ');
}

/**
 * [UI-113] ADR 223 and its amendment: a slow job as its `busy` entry keeps it: "4.2 s: The minute (the outline 2.1 s, the
 * database 1.9 s ×14)", the five slowest of what it waited on (a tenth of a second or more), each with its count when
 * more than one; "1288.9 s, 1280.2 s of it hidden: …" when the app was hidden during it, as iOS freezes it then.
 */
export function busyDetail(job: BusyJob): string {
  const named = [...job.steps]
    .filter(([, took]) => took.ms >= BUSY_STEP_MS)
    .sort((a, b) => b[1].ms - a[1].ms || ordinal(a[0], b[0]))
    .slice(0, BUSY_STEPS)
    .map(([label, took]) => `${label} ${syncSeconds(took.ms)}\u00a0s${took.count > 1 ? ` ×${took.count}` : ''}`);
  const hidden = job.hiddenMs >= BUSY_STEP_MS ? `, ${syncSeconds(job.hiddenMs)}\u00a0s of it hidden` : '';
  const evolu = job.events?.length ? `; Evolu meanwhile: ${eventCounts(job.events)}` : '';
  return `${syncSeconds(job.ms)}\u00a0s${hidden}: ${job.name}${named.length ? ` (${named.join(', ')})` : ''}${evolu}`;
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

/** ADR 224's amendment: on iOS, a job this long or longer is written with its stages' lines, "Working…" shown or not. */
export const TRACE_JOB_MS = 400;

/**
 * [UI-113] A `shown` entry's detail: "5.1 s (run after 5.0 s; the page paused 0.0 s at most); Evolu meanwhile:
 * transportClose, transportOpen, requestApplySyncMessage ×3", each of Evolu's events once, in the order it first came,
 * with its count when more than one; "Evolu logged nothing meanwhile" when it didn't.
 */
export function shownDetail(p: ShownProbe): string {
  const evolu = p.events.length ? `Evolu meanwhile: ${eventCounts(p.events)}` : 'Evolu logged nothing meanwhile';
  const s = (ms: number) => `${syncSeconds(ms)}\u00a0s`;
  return `${s(p.answeredMs)} (run after ${s(p.ranMs)}; the page paused ${s(p.pausedMs)} at most); ${evolu}`;
}

/**
 * [UI-113] ADR 224 decision 1: the hops the trace times, each on its own, in the order its lines name them; a worker made
 * for each trace, one made at the start, and two made at the start joined by a port (ADR 224's amendment); and four made at
 * the start, each rebuilding one part of the database worker, written to at each hide (its decision 3).
 */
export const TRACE_HOPS = [
  'database',
  'worker',
  'workerPort',
  'workerTimer',
  'agedWorker',
  'agedWorkerTimer',
  'pairPort',
  'sqliteFile',
  'sqliteFileTimer',
  'filePool',
  'filePoolTimer',
  'sqliteMemory',
  'sqliteMemoryTimer',
  'passedPort',
  'passedPortTimer',
  'pageTimer',
  'pagePort',
] as const;
export type TraceHop = (typeof TRACE_HOPS)[number];

/** [UI-113] ADR 224's amendment, decision 3: the database worker's parts, each rebuilt by a worker of the trace's. */
export type DatabasePart = 'sqliteFile' | 'filePool' | 'sqliteMemory' | 'passedPort';

const PART_WORDS: Record<DatabasePart, string> = {
  sqliteFile: 'SQLite over files of its own',
  filePool: 'Files held open, no SQLite',
  sqliteMemory: 'SQLite in memory',
  passedPort: 'A worker reached through a port another worker made', // Evolu's route: its coordinator makes the port
};

/** [UI-113] A part whose worker couldn't set it up, or write at a hide: its hops are still timed, so a stall still shows. */
export const partFailedDetail = (part: DatabasePart, step: 'setup' | 'write', reason: string): string =>
  `${PART_WORDS[part]}: ${step === 'setup' ? 'couldn’t be set up' : 'a write failed'}: ${reason}`;

const HOP_WORDS: Record<TraceHop, string> = {
  database: 'The database',
  worker: 'A worker made for this trace: its message',
  workerPort: 'A worker made for this trace: its port',
  workerTimer: 'A worker made for this trace: its timer',
  agedWorker: 'A worker made at the start: its message', // ADR 224's amendment: as old as Evolu's, frozen with them
  agedWorkerTimer: 'A worker made at the start: its timer',
  pairPort: 'Two workers made at the start, through a port passed between them', // Evolu's route to its database worker
  // ADR 224's amendment, decision 3: the database worker's parts, one a worker, each written to as the page is hidden
  sqliteFile: `${PART_WORDS.sqliteFile}: its message`,
  sqliteFileTimer: `${PART_WORDS.sqliteFile}: its timer`,
  filePool: `${PART_WORDS.filePool}: its message`,
  filePoolTimer: `${PART_WORDS.filePool}: its timer`,
  sqliteMemory: `${PART_WORDS.sqliteMemory}: its message`,
  sqliteMemoryTimer: `${PART_WORDS.sqliteMemory}: its timer`,
  passedPort: `${PART_WORDS.passedPort}: its message`,
  passedPortTimer: `${PART_WORDS.passedPort}: its timer`,
  pageTimer: 'The page’s timer',
  pagePort: 'The page’s port',
};

/**
 * One sample of a hop: sent `at` milliseconds after the page was shown, answered `ms` later (`Infinity` while unanswered
 * at the trace's end); `ran`: when the other side had it (the database worker ran it, the worker received it), after `at`.
 */
export interface TraceSample {
  at: number;
  ms: number;
  ran?: number | undefined;
}

/** [UI-113] ADR 224 decision 1: the first seconds after the page was shown again, every hop on its own. */
export interface ResumeTrace {
  /** How long the page had been hidden; null when it wasn't seen hidden. */
  hiddenMs: number | null;
  tracedMs: number;
  /** The wall clock's step against the monotonic one over the trace. */
  driftMs: number;
  /** The device's state, as the shell read it; null where it can't. */
  device: string | null;
  life: readonly { at: number; name: string }[];
  events: readonly { at: number; name: string }[];
  hops: Readonly<Record<TraceHop, readonly TraceSample[]>>;
}

/** A sample at least this slow is named in its hop's line; a hop answered within `TRACE_FAST_MS` counts as caught up. */
const TRACE_SLOW_MS = 50;
export const TRACE_FAST_MS = 100;
/** At most this many of a hop's slow samples are named, the slowest, in the order sent; at most `TRACE_EVENTS` events. */
const TRACE_SAMPLES = 12;
const TRACE_EVENTS = 40;

const offset = (ms: number) => `+${syncSeconds(ms)}`;
const millis = (ms: number) => (Number.isFinite(ms) ? `${Math.round(ms)}\u00a0ms` : 'no answer');

function hopLine(hop: TraceHop, samples: readonly TraceSample[]): string {
  if (!samples.length) return `${HOP_WORDS[hop]}: not sampled`;
  const worst = Math.max(...samples.map((s) => s.ms));
  const lastSlow = samples.findLastIndex((s) => s.ms >= TRACE_FAST_MS);
  const caughtUp =
    lastSlow < 0
      ? 'fast throughout'
      : lastSlow + 1 < samples.length
        ? `fast from ${offset(samples[lastSlow + 1]!.at)}\u00a0s`
        : 'still slow at the end';
  const slow = samples
    .filter((s) => s.ms >= TRACE_SLOW_MS)
    .sort((a, b) => b.ms - a.ms)
    .slice(0, TRACE_SAMPLES)
    .sort((a, b) => a.at - b.at)
    .map((s) => `${offset(s.at)} ${millis(s.ms)}${s.ran === undefined ? '' : ` (had it after ${millis(s.ran)})`}`);
  return `${HOP_WORDS[hop]}: ${samples.length} samples, worst ${millis(worst)}, ${caughtUp}${slow.length ? `; slow: ${slow.join(', ')}` : ''}`;
}

/**
 * [UI-113] ADR 224 decision 1: the trace as the diagnostic log's lines: what was traced, then each hop's samples (its
 * slowest, each sent at "+1.2" seconds after the page was shown, to the millisecond), Evolu's events and the page's life
 * with their times.
 */
export function traceLines(t: ResumeTrace): string[] {
  const hidden = t.hiddenMs === null ? 'hidden for an unknown time' : `hidden ${syncSeconds(t.hiddenMs)}\u00a0s`;
  const head = `Traced ${syncSeconds(t.tracedMs)}\u00a0s after the page was shown again, ${hidden}; the wall clock moved ${millis(t.driftMs)} against the monotonic one${t.device ? `; ${t.device}` : ''}`;
  const at = (list: readonly { at: number; name: string }[]) =>
    list
      .slice(0, TRACE_EVENTS)
      .map((e) => `${offset(e.at)} ${e.name}`)
      .join(', ');
  return [
    head,
    ...TRACE_HOPS.map((hop) => hopLine(hop, t.hops[hop])),
    `Evolu: ${t.events.length ? at(t.events) : 'nothing logged'}`,
    `The page: ${t.life.length ? at(t.life) : 'nothing changed'}`,
  ];
}

/**
 * [UI-113] ADR 224's amendment: one request through Evolu's database queue, as the iOS build measures it (storage's
 * `DatabaseRequest`): the workers' own wall-clock times, in milliseconds; `answeredAt` as the coordinator received the answer.
 */
export interface TracedRequest {
  kind: string;
  queuedAt: number;
  sentAt: number;
  answeredAt: number | null;
  ran: {
    startedAt: number;
    endedAt: number;
    fileOps: number;
    fileMs: number;
    slowest: { op: string; ms: number } | null;
    retries: readonly number[];
  } | null;
}

/** [UI-113] ADR 224's amendment: what the iOS build's measure collected over a span (storage's `Stages`). */
export interface TracedStages {
  requests: readonly TracedRequest[];
  /** Evolu's messages delivered late: their type, the context reached, when posted and when handled. */
  deliveries: readonly { message: string; to: string; postedAt: number; receivedAt: number }[];
  /** A context's event loop stalled for `ms`, until `at`. */
  gaps: readonly { in: string; at: number; ms: number }[];
  /** A lock granted late. */
  locks: readonly { name: string; in: string; requestedAt: number; grantedAt: number }[];
}

/** Evolu's words for a request, as the line says them. */
const REQUEST_WORDS: Record<string, string> = {
  'Read/Query': 'a read',
  'Read/Export': 'an export',
  'Write/Mutate': 'a write',
  CreateSyncMessages: 'making a sync message',
  ApplySyncMessage: 'applying a sync message',
};
/** The contexts' names, as the lines say them. */
const CONTEXT_WORDS: Record<string, string> = {
  page: 'the page',
  coordinator: 'the coordinator',
  database: 'the database worker',
};
const contextWords = (c: string) => CONTEXT_WORDS[c] ?? c;
/** At most this many of each line's items are named, the slowest, in the order they came. */
const TRACE_ITEMS = 12;

/** "+0.8" or "−211.4": seconds from the line's origin, before it negative. */
const signedOffset = (ms: number) => (ms < 0 ? `−${syncSeconds(-ms)}` : offset(ms));

/** The slowest `TRACE_ITEMS` of a list by `cost`, in the order of `at`. */
const slowest = <T>(items: readonly T[], cost: (x: T) => number, at: (x: T) => number) =>
  [...items]
    .sort((a, b) => cost(b) - cost(a))
    .slice(0, TRACE_ITEMS)
    .sort((a, b) => at(a) - at(b));

function requestText(r: TracedRequest, origin: number): string {
  const what = REQUEST_WORDS[r.kind] ?? r.kind;
  const head = `${signedOffset(r.queuedAt - origin)} ${what}: waited ${millis(r.sentAt - r.queuedAt)}`;
  if (!r.ran)
    return `${head}, ${r.answeredAt === null ? 'not run yet' : `answered after ${millis(r.answeredAt - r.sentAt)}`}`;
  const files = `files ${millis(r.ran.fileMs)} in ${r.ran.fileOps}${r.ran.slowest ? `, slowest ${r.ran.slowest.op} ${millis(r.ran.slowest.ms)}` : ''}`;
  const back = r.answeredAt === null ? 'no answer back' : `back ${millis(r.answeredAt - r.ran.endedAt)}`;
  return `${head}, to the database worker ${millis(r.ran.startedAt - r.sentAt)}, ran ${millis(r.ran.endedAt - r.ran.startedAt)} (${files}), ${back}`;
}

/**
 * [UI-113] ADR 224's amendment: the measure's lines over a span, from `origin` (the page shown again, or a slow job's
 * start; `since` names it): the database's requests answered in it or not yet, the slowest by their whole time, each with
 * every stage's (waited in the queue, to the database worker, ran with its file time, back to the coordinator); Evolu's
 * messages delivered late; each thread's gaps (frozen while hidden, or busy), each with when it ran again; locks granted late; the file pool's retries; and which workers' entries
 * didn't come.
 */
export function stageLines(
  s: TracedStages,
  t: { origin: number; end: number; since: string; missing: readonly string[] },
): string[] {
  const cost = (r: TracedRequest) => (r.answeredAt === null ? Infinity : r.answeredAt - r.queuedAt);
  const slow = slowest(
    s.requests.filter((r) => cost(r) >= TRACE_SLOW_MS),
    cost,
    (r) => r.queuedAt,
  );
  const open = s.requests.filter((r) => r.answeredAt === null).length;
  const retries = s.requests.flatMap((r) => r.ran?.retries ?? []);
  const at = (ms: number) => signedOffset(ms - t.origin);
  const listed = (head: string, items: readonly string[]) => `${head}: ${items.length ? items.join('; ') : 'none'}`;
  const lines = [
    `The database’s requests: ${s.requests.length} from ${t.since} to ${at(t.end)}\u00a0s${open ? `, ${open} unanswered` : ''}; ${
      slow.length ? `slow: ${slow.map((r) => requestText(r, t.origin)).join('; ')}` : 'none slow'
    }${retries.length ? `; the file pool retried its opening ${retries.length} times (${retries.map(millis).join(', ')})` : ''}`,
    listed(
      'Evolu’s messages delivered late',
      slowest(
        s.deliveries,
        (d) => d.receivedAt - d.postedAt,
        (d) => d.postedAt,
      ).map((d) => `${at(d.postedAt)} ${d.message} to ${contextWords(d.to)} ${millis(d.receivedAt - d.postedAt)}`),
    ),
    listed(
      'Threads not running',
      slowest(
        s.gaps,
        (g) => g.ms,
        (g) => g.at,
      ).map((g) => `${contextWords(g.in)} ${millis(g.ms)} until ${at(g.at)}`),
    ),
    listed(
      'Locks granted late',
      slowest(
        s.locks,
        (l) => l.grantedAt - l.requestedAt,
        (l) => l.requestedAt,
      ).map(
        (l) => `${at(l.requestedAt)} ${l.name} for ${contextWords(l.in)} after ${millis(l.grantedAt - l.requestedAt)}`,
      ),
    ),
  ];
  if (t.missing.length)
    lines.push(
      t.missing.includes('page')
        ? 'The measure isn’t in this build'
        : `Not collected: ${t.missing.map(contextWords).join(' and ')} didn’t answer in time`,
    );
  return lines;
}

/** [UI-113] A `sync` entry's detail: sync's words and the seconds since the wake began, as `syncStepDetail` writes them. */
const SYNC_SEPARATOR = '\t';

/** [UI-113] ADR 208's second amendment: a change of sync's status during a wake, kept as its words and its time. */
export const syncStepDetail = (words: string, ms: number): string => `${syncSeconds(ms)}${SYNC_SEPARATOR}${words}`;

/** "Sync: still syncing, at 2.1 s"; a detail without its seconds (another writer's) reads as its words alone. */
function syncLine(detail: string): string {
  const at = detail.indexOf(SYNC_SEPARATOR);
  if (at === -1) return `Sync: ${detail}`;
  return `Sync: ${detail.slice(at + 1)}, at ${detail.slice(0, at)}\u00a0s`;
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
 * [UI-113] The app taking a wake, measured rather than guessed: how long after iOS woke it, and whether the page loaded
 * for it (younger than the time since the wake) or was already loaded: what the page saw, not whether iOS started the
 * process (a page reloaded after a wake reads as loading). Both times are the shell's.
 */
function heardWords(entry: WakeEntry, wokenAt: number | null): string {
  const age = Number(entry.detail);
  if (wokenAt === null || entry.detail === undefined || !Number.isFinite(age)) return STEPS.heard('');
  const gap = entry.at - wokenAt;
  const how = age * 1000 <= gap ? 'it had to load first' : 'it was already loaded';
  return `The app took the wake after ${syncSeconds(gap)}\u00a0s; ${how}`;
}

/** [UI-113] The log as Settings shows it, oldest first, each entry's time in the app's words (`timeOf`, the sync status's). */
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
          : STEPS[entry.step](entry.detail ?? '');
    return `${timeOf(entry.at)} · ${words}`;
  });
}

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
      return status.problem === 'other'
        ? `sync failed: ${status.detail}`
        : `sync failed: ${problemWords(status.problem, status.detail).short}`;
  }
}

/** [UI-108] The seconds a sync took, as `synced` keeps them: one decimal. */
export const syncSeconds = (ms: number): string => (Math.round(ms / 100) / 10).toFixed(1);

export const WAKE_WORDS = {
  /** [UI-106] Q133, D173. */
  line: `Reminders added on other devices reach this device when iOS lets ${APP_DISPLAY_NAME} refresh in the background, or when you open it.`,
  heading: 'Diagnostics',
  none: 'Nothing logged yet.',
  copied: 'Diagnostics copied.',
  cleared: 'Diagnostics cleared.',
} as const;
