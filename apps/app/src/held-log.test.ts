import type { LogDetail, WakeStep } from '@cinnabar/core';
import { describe, expect, it } from 'vitest';
import { heldLog } from './held-log';

const line = { step: 'error' as const, detail: 'the start (TypeError)' as LogDetail };

/** A held writer over a log in memory whose writes fail while `failing`; `at` sets the clock. */
function writer() {
  let now = 0;
  const o = { failing: false };
  const lines: { step: WakeStep; detail?: LogDetail | undefined }[] = [];
  const failures: unknown[] = [];
  const held = heldLog(
    {
      log: async (step, detail) => {
        if (o.failing) throw new Error('disk full');
        lines.push({ step, detail });
      },
    },
    () => now,
    (e) => void failures.push(e),
  );
  return { held, lines, failures, o, at: (ms: number) => void (now = ms) };
}
const settle = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

describe('the held writer (ADR 243 decision 2)', () => {
  it('[UI-113] a burst, then the page hidden: the first written at once, the rest as one count at the hide', async () => {
    const w = writer();
    for (let i = 0; i < 4; i++) {
      w.at(i * 1_000);
      w.held.write('k', line);
    }
    w.held.flush();
    await settle();
    expect(w.lines.map((l) => l.detail)).toEqual(['the start (TypeError)', 'the start (TypeError)\ttimes\t3\t1000']);
  });

  it('[UI-113] a count whose write fails stays held, and is written at the next hide', async () => {
    const w = writer();
    w.held.write('k', line);
    w.at(1_000);
    w.held.write('k', line);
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
