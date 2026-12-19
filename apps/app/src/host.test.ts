import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

const shell = vi.hoisted(() => ({ present: false, asked: [] as string[] }));
vi.mock('./platform', () => ({
  get isTauri() {
    return shell.present;
  },
}));
vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (command: string) => (
    shell.asked.push(command),
    { os: 'macos', phraseStore: true, notifier: true, wakes: false, log: true, updateCheck: false, links: true }
  ),
}));
const { hostOf, keepNativeStorage, resolveHost } = await import('./host');

describe('the host description (R-443, ADR 207 decision 2)', () => {
  it('[UI-23] [UI-39] [UI-40] [UI-107] a browser: the update banner, the keeping ask, the scanner where there is a camera; no Keychain, no reminders', () => {
    expect(hostOf(null, { camera: true })).toEqual({
      keychain: null,
      notifier: null,
      scanner: true,
      updates: true,
      macUpdates: false,
      keeping: true,
      wakes: false,
      log: false,
      saveDialog: false,
      downloads: true,
      oneWindow: false,
      shellLinks: false,
      links: false,
    });
    expect(hostOf(null, { camera: false }).scanner).toBe(false);
  });

  it('[SYNC-21] [UI-108] [UI-23] [UI-113] [UI-81] a shell offers what its build compiled in; never the update banner or the keeping ask; the Mac app no scanner, but a diagnostic log (ADR 242’s amendment)', () => {
    expect(
      hostOf(
        { os: 'macos', phraseStore: true, notifier: true, wakes: false, log: true, updateCheck: false, links: true },
        { camera: true },
      ),
    ).toEqual({
      keychain: 'macOS',
      notifier: 'macOS',
      scanner: false,
      updates: false,
      macUpdates: false,
      keeping: false,
      wakes: false,
      log: true,
      saveDialog: true,
      downloads: true,
      oneWindow: true,
      shellLinks: true,
      links: true,
    });
    // [UI-106] [SYNC-21] [UI-23] iOS: reminders, its words naming iOS, the Keychain, and Join's scanner where the web view has a camera.
    expect(
      hostOf(
        { os: 'ios', phraseStore: true, notifier: true, wakes: true, log: true, updateCheck: false, links: true },
        { camera: true },
      ),
    ).toEqual({
      keychain: 'iOS',
      notifier: 'iOS',
      scanner: true,
      updates: false,
      macUpdates: false,
      keeping: false,
      wakes: true,
      log: true,
      saveDialog: false,
      downloads: false,
      oneWindow: true,
      shellLinks: true,
      links: true,
    });
    // [UI-81] ADR 219 amendment 2: the Mac's release build asks for the latest release; nothing else does
    expect(
      [
        { os: 'macos', updateCheck: true },
        { os: 'ios', updateCheck: true },
        { os: 'macos', updateCheck: false, links: true },
      ].map(
        (o) =>
          hostOf({ phraseStore: true, notifier: true, wakes: false, log: true, links: true, ...o }, { camera: false })
            .macUpdates,
      ),
    ).toEqual([true, false, false]);
    // [UI-117] a shell built for another OS has no `open_link` (`cfg(apple)`): a link goes the browser's way
    expect(
      hostOf(
        {
          os: 'linux',
          phraseStore: false,
          notifier: false,
          wakes: false,
          log: false,
          updateCheck: false,
          links: false,
        },
        { camera: false },
      ).shellLinks,
    ).toBe(false);
    expect(
      hostOf(
        { os: 'ios', phraseStore: true, notifier: true, wakes: true, log: true, updateCheck: false, links: true },
        { camera: false },
      ).scanner,
    ).toBe(false);
    expect(
      hostOf(
        { os: 'ios', phraseStore: false, notifier: false, wakes: false, log: false, updateCheck: false, links: false },
        { camera: true },
      ).notifier,
    ).toBeNull(); // a build without the plugin
    expect(
      hostOf(
        { os: 'linux', phraseStore: false, notifier: true, wakes: false, log: false, updateCheck: false, links: false },
        { camera: true },
      ),
    ).toMatchObject({
      notifier: null,
      scanner: false,
    }); // a fork's build: no OS name for the words, no scanner
  });

  it('[SYNC-21] asks the shell once at launch, and a browser nothing', async () => {
    shell.asked.length = 0;
    shell.present = false;
    expect((await resolveHost({ mediaDevices: undefined } as unknown as Navigator)).updates).toBe(true); // a browser's
    expect(shell.asked).toEqual([]);
    shell.present = true;
    expect((await resolveHost({ mediaDevices: undefined } as unknown as Navigator)).keychain).toBe('macOS');
    expect(shell.asked).toEqual(['shell_offers']);
  });
});

describe('keeping a native app’s storage (ADR 211 decision 2)', () => {
  it('[UI-40] a native app asks at each start and shows nothing, whatever the answer; a failure goes to the console; a browser isn’t asked here', async () => {
    const asked: string[] = [];
    const logged: unknown[][] = [];
    const storage = (answer: Promise<boolean>) => ({ persist: () => (asked.push('persist'), answer) });
    keepNativeStorage(
      hostOf(
        { os: 'ios', phraseStore: true, notifier: true, wakes: true, log: true, updateCheck: false, links: true },
        { camera: true },
      ),
      storage(Promise.resolve(false)),
      (...parts) => void logged.push(parts),
    );
    const failure = new Error('refused');
    keepNativeStorage(
      hostOf(
        { os: 'macos', phraseStore: true, notifier: true, wakes: false, log: true, updateCheck: false, links: true },
        { camera: false },
      ),
      storage(Promise.reject(failure)),
      (...parts) => void logged.push(parts),
    );
    keepNativeStorage(
      hostOf(null, { camera: false }),
      storage(Promise.resolve(true)),
      (...parts) => void logged.push(parts),
    );
    await new Promise((settled) => setTimeout(settled));
    expect([asked, logged]).toEqual([['persist', 'persist'], [['asking to keep the data', failure]]]);
  });

  it('[DATA-13] ADR 230: a native app has one window: each shell’s config opens one, so `oneWindow` holds', () => {
    for (const file of ['tauri.conf.json', 'tauri.ios.conf.json', 'tauri.macos.conf.json']) {
      const config = JSON.parse(readFileSync(new URL(`../src-tauri/${file}`, import.meta.url), 'utf8')) as {
        app?: { windows?: unknown[] };
      };
      expect(config.app?.windows?.length ?? 1, file).toBeLessThanOrEqual(1);
    }
  });
});
