import { errorLine } from '@cinnabar/core';
import type { FailureKind } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { memoryLog } from './dev-wakes';
import { heldLog } from './held-log';

const line = errorLine('the start', 'TypeError' as FailureKind); // core's held line, as `reportError` makes it

/** A held writer over a log in memory whose writes fail while `failing`; `at` sets the clock. */
function writer() {
  let now = 0;
  const o = { failing: false };
  const failures: unknown[] = [];
  const log = memoryLog({ fails: () => o.failing });
  const held = heldLog(
    log,
    () => now,
    (e) => void failures.push(e),
  );
  return { held, lines: log.written, failures, o, at: (ms: number) => void (now = ms) };
}
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('the held writer (ADR 243 decision 2)', () => {
  it('[UI-113] a burst, then the page hidden: the first written at once, the rest as one count at the hide', async () => {
    const w = writer();
    for (let i = 0; i < 4; i++) {
      w.at(i * 1_000);
      w.held.write(line);
    }
    w.held.flush();
    await settle();
    expect(w.lines.map((l) => l.detail)).toEqual(['the start (TypeError)', 'the start (TypeError)\ttimes\t3\t1000']);
  });

  it('[UI-113] a count whose write fails stays held, and is written at the next hide', async () => {
    const w = writer();
    w.held.write(line);
    w.at(1_000);
    w.held.write(line);
    w.o.failing = true;
    w.held.flush();
    await settle();
    expect(w.failures).toHaveLength(1);
    w.o.failing = false;
    w.held.flush();
    await settle();
    expect(w.lines.map((l) => l.detail)).toEqual(['the start (TypeError)', 'the start (TypeError)\ttimes\t1\t1000']);
  });
});
