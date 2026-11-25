// [UI-113] ADR 224's amendment: the unlock trace's and the request stages' words, written into the wake log's slow lines:
// each hop of the trace on its own, and what storage's measure collected over a span
// (storage's own shapes, `@cinnabar/storage/adapter`).
import type { DatabaseRequest, Stages, TraceContext } from '@cinnabar/storage/adapter';
import { logDetail, type LogDetail } from './log-detail';
import { seconds, secondsText, syncSeconds } from './wake-log';

/**
 * [UI-113] ADR 224 decision 1, ADR 232 decision 6: the hops the trace times, each on its own, in the order its lines name
 * them: the database worker's probe, and the page's own timer and port.
 */
export const TRACE_HOPS = ['database', 'pageTimer', 'pagePort'] as const;
export type TraceHop = (typeof TRACE_HOPS)[number];

const HOP_WORDS: Record<TraceHop, string> = {
  database: 'The database',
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
  /** Not answered when the page was hidden again, `ms` after it was sent: a wait that was seen, then cut short. */
  cut?: boolean;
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
  /** The page hidden again this long after it was shown, which ended the trace; null if it wasn't. */
  hiddenAgainMs?: number | null;
}

/** A sample at least this slow is named in its hop's line; a hop answered within `TRACE_FAST_MS` counts as caught up. */
const TRACE_SLOW_MS = 50;
export const TRACE_FAST_MS = 100;
/** At most this many of a hop's slow samples are named, the slowest, in the order sent; at most `TRACE_EVENTS` events. */
const TRACE_SAMPLES = 12;
const TRACE_EVENTS = 40;

const offset = (ms: number) => `+${syncSeconds(ms)}`;
const millis = (ms: number) => (Number.isFinite(ms) ? `${Math.round(ms)}\u00a0ms` : 'no answer');

/** A hop answered within `TRACE_FAST_MS` every time. */
const fastThroughout = (samples: readonly TraceSample[]) =>
  samples.length > 0 && samples.every((s) => s.ms < TRACE_FAST_MS);

/** ADR 232 decision 5: the hops fast throughout, in one line: "Fast throughout, worst 13 ms: the page's timer, …". */
function fastLine(hops: readonly TraceHop[], all: Readonly<Record<TraceHop, readonly TraceSample[]>>): string[] {
  if (!hops.length) return [];
  const worst = Math.max(...hops.flatMap((hop) => all[hop].map((s) => s.ms)));
  return [`Fast throughout, worst ${millis(worst)}: ${hops.map((hop) => HOP_WORDS[hop].toLowerCase()).join(', ')}`];
}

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
    .map(
      (s) =>
        `${offset(s.at)} ${s.cut ? `no answer in ${millis(s.ms)}, then hidden` : millis(s.ms)}${s.ran === undefined ? '' : ` (had it after ${millis(s.ran)})`}`,
    );
  return `${HOP_WORDS[hop]}: ${samples.length} samples, worst ${millis(worst)}, ${caughtUp}${slow.length ? `; slow: ${slow.join(', ')}` : ''}`;
}

/**
 * [UI-113] ADR 224 decision 1: the trace as the diagnostic log's lines: what was traced (and that a hide ended
 * it), then each slow hop's samples (its slowest, each sent at "+1.2" seconds after the page was shown, to the
 * millisecond), the hops fast throughout in one line (ADR 232 decision 5), Evolu's events and the page's life with their
 * times.
 */
export function traceLines(t: ResumeTrace): LogDetail[] {
  const hidden = t.hiddenMs === null ? 'hidden for an unknown time' : `hidden ${seconds(t.hiddenMs)}`;
  const head = `Traced ${seconds(t.tracedMs)} after the page was shown again, ${hidden}; the wall clock moved ${millis(t.driftMs)} against the monotonic one${t.device ? `; ${t.device}` : ''}`;
  const at = (list: readonly { at: number; name: string }[]) =>
    list
      .slice(0, TRACE_EVENTS)
      .map((e) => `${offset(e.at)} ${e.name}`)
      .join(', ');
  const fast = TRACE_HOPS.filter((hop) => fastThroughout(t.hops[hop]));
  const again =
    t.hiddenAgainMs == null ? [] : [`Hidden again at ${secondsText(offset(t.hiddenAgainMs))}: the trace ended`];
  return [
    head,
    ...again,
    ...TRACE_HOPS.filter((hop) => !fast.includes(hop)).map((hop) => hopLine(hop, t.hops[hop])),
    ...fastLine(fast, t.hops),
    `Evolu: ${t.events.length ? at(t.events) : 'nothing logged'}`,
    `The page: ${t.life.length ? at(t.life) : 'nothing changed'}`,
  ].map(logDetail);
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
 * start; `since` names it: the page shown or hidden, or a job by its name): the database's requests answered in it or not yet, the slowest by their whole time, each with
 * every stage's (waited in the queue, to the database worker, ran with its file time, back to the coordinator); Evolu's
 * messages delivered late; each thread's gaps (frozen while hidden, or busy), each with when it ran again; locks granted late; the file pool's retries; and which workers' entries
 * didn't come.
 */
export function stageLines(
  s: Stages,
  t: { origin: number; end: number; since: 'shown' | 'hidden' | { job: string }; missing: readonly TraceContext[] },
): LogDetail[] {
  const since = typeof t.since === 'string' ? t.since : `the start of “${t.since.job}”`;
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
    `The database’s requests: ${s.requests.length} from ${since} to ${secondsText(at(t.end))}${open ? `, ${open} unanswered` : ''}; ${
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
  return lines.map(logDetail);
}
