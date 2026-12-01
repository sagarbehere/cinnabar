import { testDetail } from '@cinnabar/core/testing';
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
    new Promise<void>((resolve: (v?: never) => void, reject) => {
      if (command === 'device_facts')
        return resolve({ os: 'ios', build: '2240', system: 'Version 27.2', model: 'iPhone18,2' } as never);
      if (command !== 'log_wake_lines') return reject(new Error(`unexpected ${command}`));
      held.push(() => {
        if (args.lines.some((l) => l.detail === 'fail')) return reject(new Error('refused'));
        written.push(...args.lines.map((l) => `${l.step} ${l.detail}`));
        resolve();
      });
    }),
}));
vi.mock('@tauri-apps/api/event', () => ({ listen: async () => () => {} }));

const { deviceLog, deviceWakes } = await import('./tauri-wakes');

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
    const one = deviceWakes({ wakes: true, log: true })!;
    const other = deviceWakes({ wakes: true, log: true })!; // the page's one shell, asked again
    expect(other).toBe(one);
    const a = one.logTogether([
      { step: 'busy', detail: testDetail('A') },
      { step: 'trace', detail: testDetail('A1') },
      { step: 'trace', detail: testDetail('A2') },
    ]);
    const b = other.logTogether([
      { step: 'shown', detail: testDetail('B') },
      { step: 'trace', detail: testDetail('B1') },
    ]);
    const c = one.log('asked');
    await drain();
    await Promise.all([a, b, c]);
    expect(written).toEqual(['busy A', 'trace A1', 'trace A2', 'shown B', 'trace B1', 'asked null']);
  });

  it('[UI-113] ADR 242’s amendment, decision 5: the Mac keeps the log without wakes; on iOS the wakes write through the same log, in one order', async () => {
    written.length = 0;
    expect(deviceWakes({ wakes: false, log: true })).toBeNull(); // the Mac
    expect(deviceLog({ log: false })).toBeNull(); // a browser
    const log = deviceLog({ log: true })!;
    const wakes = deviceWakes({ wakes: true, log: true })!;
    const a = log.logTogether([
      { step: 'busy', detail: testDetail('A') },
      { step: 'trace', detail: testDetail('A1') },
    ]);
    const b = wakes.log('asked');
    await drain();
    await Promise.all([a, b]);
    expect(written).toEqual(['busy A', 'trace A1', 'asked null']);
  });

  it('[UI-113] ADR 232 decision 2: a refused group fails its own caller, none of it written; the writes after it still go', async () => {
    written.length = 0;
    const shell = deviceWakes({ wakes: true, log: true })!;
    const failing = shell.logTogether([
      { step: 'trace', detail: testDetail('fail') },
      { step: 'trace', detail: testDetail('after the failure') },
    ]);
    const next = shell.log('asked');
    await drain();
    await expect(failing).rejects.toThrow('refused');
    await next;
    expect(written).toEqual(['asked null']);
  });

  it('[UI-113] ADR 232 decision 2: the start line is written once a page, first: what a slow start writes after it comes after it', async () => {
    written.length = 0;
    const early = deviceWakes({ wakes: true, log: true })!; // App.vue's, before the storage opens
    const facts = early.started();
    const slow = early.logTogether([{ step: 'busy', detail: testDetail('Open the account') }]); // the start's own line, later
    const again = deviceWakes({ wakes: true, log: true })!.started(); // the store's, at its start
    await drain();
    await Promise.all([facts, slow, again]);
    expect(written).toEqual(['started 2240', 'busy Open the account']);
    expect(await again).toEqual(await facts);
  });
});
