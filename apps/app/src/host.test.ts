import { describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ present: false, asked: [] as string[] }));
vi.mock('./platform', () => ({ get isTauri() { return shell.present; } }));
vi.mock('@tauri-apps/api/core', () => ({ invoke: async (command: string) => (shell.asked.push(command), { os: 'macos', phraseStore: true, notifier: true }) }));
const { hostOf, resolveHost } = await import('./host');

describe('the host description (R-443, ADR 207 decision 2)', () => {
  it('[UI-23] [UI-39] [UI-40] [UI-107] a browser: the update banner, the keeping ask, the scanner where there is a camera; no Keychain, no reminders', () => {
    expect(hostOf(null, { camera: true })).toEqual({ shell: { kind: 'browser' }, keychain: false, notifier: null, scanner: true, updates: true, keeping: true });
    expect(hostOf(null, { camera: false }).scanner).toBe(false);
  });

  it('[SYNC-21] [UI-108] a shell offers what its build compiled in, whatever the browser offers; never the update banner, the keeping ask or the scanner yet', () => {
    expect(hostOf({ os: 'macos', phraseStore: true, notifier: true }, { camera: true })).toEqual({ shell: { kind: 'tauri', os: 'macos' }, keychain: true, notifier: 'macOS', scanner: false, updates: false, keeping: false });
    // [UI-106] iOS from ADR 207 unit 3: reminders, its words naming iOS; the Keychain not offered before unit 4.
    expect(hostOf({ os: 'ios', phraseStore: false, notifier: true }, { camera: true })).toEqual({ shell: { kind: 'tauri', os: 'ios' }, keychain: false, notifier: 'iOS', scanner: false, updates: false, keeping: false });
    expect(hostOf({ os: 'ios', phraseStore: false, notifier: false }, { camera: true }).notifier).toBeNull(); // a build without the plugin
    expect(hostOf({ os: 'linux', phraseStore: false, notifier: false }, { camera: false }).shell).toEqual({ kind: 'tauri', os: 'other' }); // a fork's build
  });

  it('[SYNC-21] asks the shell once at launch, and a browser nothing', async () => {
    shell.asked.length = 0;
    shell.present = false;
    expect((await resolveHost({ mediaDevices: undefined } as unknown as Navigator)).shell).toEqual({ kind: 'browser' });
    expect(shell.asked).toEqual([]);
    shell.present = true;
    expect((await resolveHost({ mediaDevices: undefined } as unknown as Navigator)).keychain).toBe(true);
    expect(shell.asked).toEqual(['shell_offers']);
  });
});
