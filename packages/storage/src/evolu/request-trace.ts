// [UI-113] ADR 224's amendment: the iOS build's measure of every stage a database request passes, and of what can hold any
// job. Code inserted into Evolu's files as the iOS build bundles them (`scripts/lib/evolu-trace.ts`) records entries, under
// the names below and with each context's own times, in the page and in every Evolu worker:
// - each request of the database's queue: queued and sent by the coordinating worker, received and ended by the database
//   worker with its file operations, its answer received back by the coordinator;
// - each of Evolu's messages delivered late, by its type and the context it was delivered to;
// - each gap in a context's event loop (its thread frozen or busy);
// - each lock granted late (Evolu's, and this device's values' "one window at a time").
// They are read here, tolerantly (another build's or a broken entry is left out).

import type { DatabaseRequest, Delivery, FileOp, LockWait, Stages, ThreadGap, TraceContext } from '../adapter';

/**
 * Where the inserted code keeps its entries: each context (the page and each Evolu worker) records into its own ring, in
 * memory, posting nothing while it works; the page asks every context for its ring on `TRACE_CHANNEL` only when it writes
 * a slow line (`collect` in `web.ts`), so the measure adds no messages to the paths it measures until then.
 */
export const TRACE_KEYS = {
  /** `globalThis[Symbol.for(…)]`: the context's recorder, `(name, detail) => void`. */
  record: 'cinnabar.trace',
  /** `globalThis[Symbol.for(…)]`: the context's ring of `{ name, detail }`. */
  ring: 'cinnabar.traceRing',
  /** `globalThis[Symbol.for(…)]`: the context's name, one of `TRACE_CONTEXTS`. */
  context: 'cinnabar.traceContext',
  /** `globalThis[Symbol.for(…)]`: ADR 232 decision 5: the context's switch, `(on: boolean) => void`. */
  detailed: 'cinnabar.traceDetailed',
} as const;
export const TRACE_CHANNEL = 'cinnabar:trace';
/** Each context's name, as the inserted code writes it on its entries: the page, Evolu's two workers, any other worker. */
export const TRACE_CONTEXTS = {
  page: 'page',
  coordinator: 'coordinator',
  database: 'database',
  worker: 'worker',
} as const satisfies { [C in TraceContext]: C };
/** The contexts that answer a collection: the page's own ring is read directly. */
export const TRACE_WORKERS = [TRACE_CONTEXTS.coordinator, TRACE_CONTEXTS.database] as const;
/** How many entries each context's ring keeps: a trace's 30 s of probes, every 0.3 s, several entries each, with room for minutes before. */
export const TRACE_RING_SIZE = 5_000;

/** The names the inserted code posts under; the plugin writes them from here. */
export const TRACE_NAMES = {
  sent: 'cinnabarTraceSent',
  answered: 'cinnabarTraceAnswered',
  ran: 'cinnabarTraceRan',
  delivered: 'cinnabarTraceDelivered',
  gap: 'cinnabarTraceGap',
  lock: 'cinnabarTraceLock',
} as const;

type Detail = Record<string, unknown>;
const isDetail = (v: unknown): v is Detail => typeof v === 'object' && v !== null;
const num = (d: Detail, k: string): number | undefined => (typeof d[k] === 'number' ? (d[k] as number) : undefined);
const str = (d: Detail, k: string): string | undefined => (typeof d[k] === 'string' ? (d[k] as string) : undefined);

function fileOp(v: unknown): FileOp | null {
  if (!isDetail(v)) return null;
  const op = str(v, 'op');
  const ms = num(v, 'ms');
  return op === undefined || ms === undefined ? null : { op, ms };
}

/** Reads each of `keys` from an entry: all there with their kinds, or undefined (another build's, or broken). */
function fields<K extends string>(d: Detail, numbers: readonly K[], strings: readonly string[] = []) {
  const out: Record<string, number | string> = {};
  for (const k of numbers) {
    const v = num(d, k);
    if (v === undefined) return undefined;
    out[k] = v;
  }
  for (const k of strings) {
    const v = str(d, k);
    if (v === undefined) return undefined;
    out[k] = v;
  }
  return out;
}

const READERS = {
  [TRACE_NAMES.sent]: (d: Detail) =>
    fields(d, ['queuedAt', 'sentAt'], ['kind', 'attempt']) as
      (Omit<DatabaseRequest, 'answeredAt' | 'ran'> & { attempt: string }) | undefined,
  [TRACE_NAMES.answered]: (d: Detail) =>
    fields(d, ['answeredAt'], ['attempt']) as { answeredAt: number; attempt: string } | undefined,
  [TRACE_NAMES.ran]: (d: Detail) => {
    const times = fields(d, ['startedAt', 'endedAt'], ['attempt']) as
      { startedAt: number; endedAt: number; attempt: string } | undefined;
    if (!times) return undefined;
    return {
      ...times,
      fileOps: num(d, 'fileOps') ?? 0,
      fileMs: num(d, 'fileMs') ?? 0,
      slowest: fileOp(d.slowest),
      retries: Array.isArray(d.retries) ? d.retries.filter((r): r is number => typeof r === 'number') : [],
    };
  },
  [TRACE_NAMES.delivered]: (d: Detail) =>
    fields(d, ['postedAt', 'receivedAt'], ['message', 'to']) as Delivery | undefined,
  [TRACE_NAMES.gap]: (d: Detail) => fields(d, ['at', 'ms'], ['in']) as ThreadGap | undefined,
  [TRACE_NAMES.lock]: (d: Detail) => fields(d, ['requestedAt', 'grantedAt'], ['name', 'in']) as LockWait | undefined,
};
type Name = keyof typeof READERS;
type Read = { [N in Name]: { name: N; entry: NonNullable<ReturnType<(typeof READERS)[N]>> } }[Name];

/** The requests made of their entries: each answered within the span, or not yet, in the order sent. */
function requestsOf(read: readonly Read[], from: number, to: number): DatabaseRequest[] {
  const sent = new Map<string, Omit<DatabaseRequest, 'answeredAt' | 'ran'>>();
  const answered = new Map<string, number>();
  const ran = new Map<string, NonNullable<DatabaseRequest['ran']>>();
  for (const r of read) {
    if (r.name === TRACE_NAMES.sent) {
      const { attempt, ...request } = r.entry;
      sent.set(attempt, request);
    } else if (r.name === TRACE_NAMES.answered) answered.set(r.entry.attempt, r.entry.answeredAt);
    else if (r.name === TRACE_NAMES.ran) {
      const { attempt, ...times } = r.entry;
      ran.set(attempt, times);
    }
  }
  return [...sent]
    .map(([attempt, r]) => ({ ...r, answeredAt: answered.get(attempt) ?? null, ran: ran.get(attempt) ?? null }))
    .filter((r) => r.queuedAt <= to && (r.answeredAt === null || r.answeredAt >= from))
    .sort((a, b) => a.sentAt - b.sentAt);
}

/**
 * The entries as they reach the page, and what they say between two instants: every one by default, as a collection reads
 * every context's ring whole (a cap could split a request's entries); `kept`, a ring of the newest.
 */
export function requestTrace(kept = Infinity) {
  const read: Read[] = [];
  return {
    /** Keeps an entry the inserted code posted; one it can't read is left out. */
    add(name: string, detail: unknown): void {
      if (!(name in READERS) || !isDetail(detail)) return;
      const entry = READERS[name as Name](detail);
      if (!entry) return;
      read.push({ name, entry } as Read);
      if (read.length > kept) read.splice(0, read.length - kept);
    },
    /**
     * Between `from` and `to`: the requests answered then or not yet, and the late deliveries, the gaps and the late locks
     * that ended then.
     */
    between(from: number, to: number): Stages {
      const within = (at: number) => at >= from && at <= to;
      return {
        requests: requestsOf(read, from, to),
        deliveries: read.flatMap((r) =>
          r.name === TRACE_NAMES.delivered && within(r.entry.receivedAt) ? [r.entry] : [],
        ),
        gaps: read.flatMap((r) => (r.name === TRACE_NAMES.gap && within(r.entry.at) ? [r.entry] : [])),
        locks: read.flatMap((r) => (r.name === TRACE_NAMES.lock && within(r.entry.grantedAt) ? [r.entry] : [])),
      };
    },
  };
}
