// [UI-113] ADR 224's amendment, decision 3: what the trace's workers share, and what a worker rebuilding one part of the
// database worker does. Each part (SQLite over a file pool of its own, the file pool alone, SQLite in memory) is set up as
// its worker starts and written to each time the page is hidden, as the hiding save writes; the trace asks it, as every
// worker of the trace, when it had a message, so the part that stalls when the database worker does names the trigger.
// No Evolu here: the app's echo worker imports this too.

/** An ask of a trace's worker: answered with when it had it, at once or after a `setTimeout(0)` of its own. */
export interface TraceAsk {
  id: number;
  timer?: boolean;
}
export interface TraceAnswer {
  id: number;
  had: number;
}

/** Answers an ask as every worker of the trace does: `had` by the wall clock the page also reads. */
export function answerAsk(reply: (a: TraceAnswer) => void, ask: TraceAsk, now: () => number): void {
  const had = now();
  if (ask.timer) setTimeout(() => reply({ id: ask.id, had }), 0);
  else reply({ id: ask.id, had });
}

/** The parts a worker of storage's rebuilds (core's `DatabasePart` but Evolu's route, which the app's echo workers rebuild). */
export type StoredPart = 'sqliteFile' | 'filePool' | 'sqliteMemory';

/** What a part holds: written at each hide. */
export interface PartStore {
  write: (bytes: Uint8Array<ArrayBuffer>) => void;
}

/** What a part's worker is sent: its part as it starts, the hide's write, the trace's asks. */
export type PartMessage = { part: StoredPart } | { written: true } | TraceAsk;
/** What it answers: an ask's answer, or why its setup or a write failed. */
export type PartReply = TraceAnswer | { failed: 'setup' | 'write'; reason: string };

/** What a part writes at each hide: one page of SQLite's, about what the hiding save writes. */
export const PART_WRITE_BYTES = 4096;

const reasonOf = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/**
 * A part's worker: sets up its part when told which, writes it at each hide, answers every ask whatever its part's state
 * (the hop times the thread, not the part). A hide before the part is set up writes nothing; a failure is answered once
 * for the setup, once for each write that failed.
 */
export function partWorker(d: {
  open: (part: StoredPart) => Promise<PartStore>;
  now: () => number;
  reply: (r: PartReply) => void;
}): (m: PartMessage) => void {
  let store: PartStore | null = null;
  let writes = 0;
  return (m) => {
    if ('part' in m)
      d.open(m.part).then(
        (s) => (store = s),
        (e: unknown) => d.reply({ failed: 'setup', reason: reasonOf(e) }),
      );
    else if ('written' in m) {
      if (!store) return;
      try {
        store.write(new Uint8Array(PART_WRITE_BYTES).fill(++writes % 256)); // a different page each time
      } catch (e) {
        d.reply({ failed: 'write', reason: reasonOf(e) });
      }
    } else answerAsk(d.reply, m, d.now);
  };
}
