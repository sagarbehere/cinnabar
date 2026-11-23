// [UI-113] ADR 224's amendment of 2026-11-23: the iOS build's measure of Evolu's database queue. Code inserted into Evolu's
// files as the iOS build bundles them (`scripts/lib/evolu-trace.ts`) logs each request through Evolu's own debug log,
// under the names below, with the workers' own times: the coordinating worker as it sends a request to the database worker
// and as the answer comes; the database worker as it ends one, with its file operations. They reach the page as Evolu's other
// events do (`events.ts`), are read here, tolerantly (another build's or a broken entry is left out), and joined by attempt.

/** The names the inserted code logs under; the plugin writes them from here. */
export const TRACE_NAMES = {
  sent: 'cinnabarTraceSent',
  answered: 'cinnabarTraceAnswered',
  ran: 'cinnabarTraceRan',
} as const;

/** A file operation of the database worker's, by name, and how long it took. */
interface FileOp {
  op: string;
  ms: number;
}

/** One request through Evolu's database queue, as far as it got: times are the workers' wall clock, in milliseconds. */
export interface DatabaseRequest {
  /** Evolu's words for it: "Read/Query", "Write/Mutate", "CreateSyncMessages", "ApplySyncMessage". */
  kind: string;
  queuedAt: number;
  sentAt: number;
  /** Not yet answered when read. */
  answeredAt: number | null;
  /** The database worker's own times and file operations; null until it ended the request. */
  ran: {
    startedAt: number;
    endedAt: number;
    fileOps: number;
    fileMs: number;
    slowest: FileOp | null;
    /** The file pool's retries of its opening since the last request ended, each with its delay. */
    retries: readonly number[];
  } | null;
}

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

/** Each name's entry read, or undefined when it lacks what it must say (another build's, or broken). */
const READERS = {
  [TRACE_NAMES.sent]: (d: Detail): Omit<DatabaseRequest, 'answeredAt' | 'ran'> | undefined => {
    const kind = str(d, 'kind');
    const queuedAt = num(d, 'queuedAt');
    const sentAt = num(d, 'sentAt');
    return kind === undefined || queuedAt === undefined || sentAt === undefined
      ? undefined
      : { kind, queuedAt, sentAt };
  },
  [TRACE_NAMES.answered]: (d: Detail): number | undefined => num(d, 'answeredAt'),
  [TRACE_NAMES.ran]: (d: Detail): DatabaseRequest['ran'] | undefined => {
    const startedAt = num(d, 'startedAt');
    const endedAt = num(d, 'endedAt');
    if (startedAt === undefined || endedAt === undefined) return undefined;
    return {
      startedAt,
      endedAt,
      fileOps: num(d, 'fileOps') ?? 0,
      fileMs: num(d, 'fileMs') ?? 0,
      slowest: fileOp(d.slowest),
      retries: Array.isArray(d.retries) ? d.retries.filter((r): r is number => typeof r === 'number') : [],
    };
  },
};

/** How many entries are kept: a trace's 30 s of probes, every 0.3 s, three entries each, with room for minutes before. */
const ENTRIES_KEPT = 3_000;

/**
 * The requests' entries as they reach the page, kept in their own ring (so the probes' own requests never push Evolu's
 * other events out), and the requests made of them.
 */
export function requestTrace(kept = ENTRIES_KEPT) {
  const entries: { name: string; detail: Detail }[] = [];
  return {
    /** Keeps an entry of the inserted code's; false for any other, which the caller keeps as an event. */
    add(name: string, detail: unknown): boolean {
      if (!Object.values(TRACE_NAMES).includes(name as never)) return false;
      if (!isDetail(detail)) return true; // one of ours, unreadable: not an event either
      entries.push({ name, detail });
      if (entries.length > kept) entries.splice(0, entries.length - kept);
      return true;
    },
    /** The requests answered at or after `at`, or not answered yet, in the order they were sent. */
    since(at: number): DatabaseRequest[] {
      const sent = new Map<string, Omit<DatabaseRequest, 'answeredAt' | 'ran'>>();
      const answered = new Map<string, number>();
      const ran = new Map<string, NonNullable<DatabaseRequest['ran']>>();
      for (const { name, detail } of entries) {
        const attempt = str(detail, 'attempt');
        if (attempt === undefined) continue;
        const read = READERS[name as keyof typeof READERS](detail);
        if (read === undefined) continue;
        if (name === TRACE_NAMES.sent) sent.set(attempt, read as Omit<DatabaseRequest, 'answeredAt' | 'ran'>);
        else if (name === TRACE_NAMES.answered) answered.set(attempt, read as number);
        else ran.set(attempt, read as NonNullable<DatabaseRequest['ran']>);
      }
      return [...sent]
        .map(([attempt, r]) => ({ ...r, answeredAt: answered.get(attempt) ?? null, ran: ran.get(attempt) ?? null }))
        .filter((r) => r.answeredAt === null || r.answeredAt >= at)
        .sort((a, b) => a.sentAt - b.sentAt);
    },
  };
}
