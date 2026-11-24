// [UI-113] ADR 224's amendment: the unlock trace's and the request stages' words, written into the wake log's slow lines:
// each hop of the trace on its own, the database worker's parts, and what storage's measure collected over a span
// (storage's own shapes, `@cinnabar/storage/adapter`).
import type { DatabaseRequest, Stages, StoredPart, TraceContext } from '@cinnabar/storage/adapter';
import { seconds, secondsText, syncSeconds } from './wake-log';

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
export type DatabasePart = StoredPart | 'passedPort'; // storage's parts, and Evolu's route the app's echo workers rebuild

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
        ? `fast from ${secondsText(offset(samples[lastSlow + 1]!.at))}`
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
  const hidden = t.hiddenMs === null ? 'hidden for an unknown time' : `hidden ${seconds(t.hiddenMs)}`;
  const head = `Traced ${seconds(t.tracedMs)} after the page was shown again, ${hidden}; the wall clock moved ${millis(t.driftMs)} against the monotonic one${t.device ? `; ${t.device}` : ''}`;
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

/** Evolu's words for a request, as the line says them. */
const REQUEST_WORDS: Record<string, string> = {
  'Read/Query': 'a read',
  'Read/Export': 'an export',
  'Write/Mutate': 'a write',
  CreateSyncMessages: 'making a sync message',
  ApplySyncMessage: 'applying a sync message',
};
/** The contexts' names, as the lines say them. */
const CONTEXT_WORDS: Record<TraceContext, string> = {
  page: 'the page',
  coordinator: 'the coordinator',
  database: 'the database worker',
  worker: 'another worker',
};
const contextWords = (c: string) => (Object.hasOwn(CONTEXT_WORDS, c) ? CONTEXT_WORDS[c as TraceContext] : c); // another build's: as written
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

function requestText(r: DatabaseRequest, origin: number): string {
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
  s: Stages,
  t: { origin: number; end: number; since: string; missing: readonly TraceContext[] },
): string[] {
  const cost = (r: DatabaseRequest) => (r.answeredAt === null ? Infinity : r.answeredAt - r.queuedAt);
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
    `The database’s requests: ${s.requests.length} from ${t.since} to ${secondsText(at(t.end))}${open ? `, ${open} unanswered` : ''}; ${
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
