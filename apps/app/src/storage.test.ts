import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// [VIEW-02] ADR 083: a new account's recovery phrase is kept only once the account is set up.

vi.mock('@cinnabar/storage/evolu/web', () => ({
  openEvoluWeb: vi.fn(async (o: { mnemonic?: string }) => ({ adapter: {}, localState: {}, mnemonic: o.mnemonic ?? 'new phrase' })),
}));

const stored = new Map<string, string>();
beforeEach(() => {
  stored.clear();
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => void stored.set(k, v) });
});
afterEach(() => vi.unstubAllGlobals());

describe('opening the account (ADR 083)', () => {
  it('[VIEW-02] a new account is created, but its phrase is kept only by keep(): a first launch that stops before then starts again as new', async () => {
    const { openStorage } = await import('./storage');
    const first = await openStorage(() => {}, () => {});
    expect(first.created).toBe(true);
    expect(stored.size).toBe(0); // interrupted here: nothing kept
    expect((await openStorage(() => {}, () => {})).created).toBe(true);
    first.keep();
    const again = await openStorage(() => {}, () => {});
    expect([again.created, again.mnemonic]).toEqual([false, 'new phrase']);
    again.keep(); // keeping an account that was opened changes nothing
    expect([...stored.values()]).toEqual(['new phrase']);
  });
});
