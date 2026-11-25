// [UI-113] The diagnostic log written in order: a group of lines is never split by another write (ADR 224's amendment).
import { describe, expect, it, vi } from 'vitest';

const written: string[] = [];
/**
 * Each write's answer, held until the test lets it go, as the shell might be slow: a group's lines in one call, written
 * whole or not at all, as the shell writes its file; a group with a detail of "fail" is refused.
 */
const held: (() => void)[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (command: string, args: { lines: { step: string; detail: string | null }[] }) =>
    new Promise<void>((resolve, reject) => {
      if (command !== 'log_wake_lines') return reject(new Error(`unexpected ${command}`));
      held.push(() => {
        if (args.lines.some((l) => l.detail === 'fail')) return reject(new Error('refused'));
        written.push(...args.lines.map((l) => `${l.step} ${l.detail}`));
        resolve();
      });
    }),
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));

const { deviceWakes } = await import('./tauri-wakes');

/** Lets every held write answer, as each comes. */
async function drain() {
  for (let i = 0; i < 50; i++) {
    held.shift()?.();
    await Promise.resolve();
    await Promise.resolve();
  }
}

describe('[UI-113] the diagnostic log’s writes', () => {
  it('[UI-113] a group written while another is being written waits, and a single line after both comes after both; across shells', async () => {
    const one = deviceWakes({ wakes: true })!;
    const other = deviceWakes({ wakes: true })!; // the store's and the trace's are separate shells, writing one log
    const a = one.logTogether([
      { step: 'busy', detail: 'A' },
      { step: 'trace', detail: 'A1' },
      { step: 'trace', detail: 'A2' },
    ]);
    const b = other.logTogether([
      { step: 'shown', detail: 'B' },
      { step: 'trace', detail: 'B1' },
    ]);
    const c = one.log('asked');
    await drain();
    await Promise.all([a, b, c]);
    expect(written).toEqual(['busy A', 'trace A1', 'trace A2', 'shown B', 'trace B1', 'asked null']);
  });

  it('[UI-113] ADR 232 decision 2: a refused group fails its own caller, none of it written; the writes after it still go', async () => {
    written.length = 0;
    const shell = deviceWakes({ wakes: true })!;
    const failing = shell.logTogether([
      { step: 'trace', detail: 'fail' },
      { step: 'trace', detail: 'after the failure' },
    ]);
    const next = shell.log('asked');
    await drain();
    await expect(failing).rejects.toThrow('refused');
    await next;
    expect(written).toEqual(['asked null']);
  });
});
