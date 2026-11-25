import { afterEach, describe, expect, it, vi } from 'vitest';
import { answerAsk, PART_WRITE_BYTES, partWorker, type PartReply, type PartStore } from './trace-parts';

/** A part worker over a part that opens when `opened` settles, its answers kept. */
function worker(opened: Promise<PartStore>) {
  const replies: PartReply[] = [];
  const handle = partWorker({ open: () => opened, now: () => 1_000, reply: (r) => replies.push(r) });
  return { handle, replies };
}
const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

describe('[UI-113] ADR 224 decision 3: a worker rebuilding a part of the database worker', () => {
  afterEach(() => vi.useRealTimers());

  it('[UI-113] answers an ask with when it had it, at once, or after a timer of its own', () => {
    vi.useFakeTimers();
    const answers: unknown[] = [];
    answerAsk(
      (a) => answers.push(a),
      { id: 1 },
      () => 5,
    );
    answerAsk(
      (a) => answers.push(a),
      { id: 2, timer: true },
      () => 6,
    );
    expect(answers).toEqual([{ id: 1, had: 5 }]);
    vi.runAllTimers();
    expect(answers).toEqual([
      { id: 1, had: 5 },
      { id: 2, had: 6 },
    ]);
  });

  it('[UI-113] writes a page at each hide once set up, a different page each time, and answers asks meanwhile', async () => {
    const written: Uint8Array[] = [];
    const w = worker(Promise.resolve({ write: (b) => written.push(b) }));
    w.handle({ written: true }); // before the part is set up: nothing to write yet
    w.handle({ part: 'sqliteFile' });
    w.handle({ id: 7 }); // the thread answers whatever the part's state
    await settle();
    w.handle({ written: true });
    w.handle({ written: true });
    expect(written.map((b) => [b.length, b[0]])).toEqual([
      [PART_WRITE_BYTES, 1],
      [PART_WRITE_BYTES, 2],
    ]);
    expect(w.replies).toEqual([{ id: 7, had: 1_000 }]);
  });

  it('[UI-113] answers a failed setup once, and each failed write, with the error’s words, its causes followed (failureWords)', async () => {
    const failing = worker(Promise.reject(new DOMException('no OPFS here', 'NotAllowedError')));
    failing.handle({ part: 'filePool' });
    await settle();
    failing.handle({ written: true }); // never set up: no write, no second answer
    expect(failing.replies).toEqual([{ failed: 'setup', reason: 'NotAllowedError: no OPFS here' }]);

    const full = worker(
      Promise.resolve({
        write: () => {
          throw new DOMException('the disk is full', 'QuotaExceededError');
        },
      }),
    );
    full.handle({ part: 'sqliteMemory' });
    await settle();
    full.handle({ written: true });
    full.handle({ written: true });
    expect(full.replies).toEqual([
      { failed: 'write', reason: 'QuotaExceededError: the disk is full' },
      { failed: 'write', reason: 'QuotaExceededError: the disk is full' },
    ]);
  });

  it('[UI-113] a failure says what caused it: the typed error a result carried, and its own cause', async () => {
    const typed = { type: 'SqliteWasmCompileError', cause: new RangeError('Out of memory') };
    const failing = worker(Promise.reject(new Error('SqliteWasmCompileError', { cause: typed })));
    failing.handle({ part: 'sqliteMemory' });
    await settle();
    expect(failing.replies).toEqual([
      { failed: 'setup', reason: 'SqliteWasmCompileError ← SqliteWasmCompileError ← RangeError: Out of memory' },
    ]);
  });
});
