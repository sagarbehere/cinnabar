// [UI-113] The diagnostic log written in order: a group of lines is never split by another write (ADR 224's amendment).
import { describe, expect, it, vi } from 'vitest';

const written: string[] = [];
/** Each write's answer, held until the test lets it go, as the shell might be slow. */
const held: (() => void)[] = [];
vi.mock('@tauri-apps/api/core', () => ({
  invoke: (_command: string, args: { step: string; detail: string | null }) =>
    new Promise<void>((resolve) => {
      written.push(`${args.step} ${args.detail}`);
      held.push(resolve);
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
});
