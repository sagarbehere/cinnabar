// R-443 ADR 207 decision 2: what this app runs in and what it offers, resolved once at launch. A native shell says
// what it has (`shell_offers`, src-tauri/src/lib.rs, answered from the cfgs that compile it in); a browser offers what
// a web page has. Every gate reads this, never `isTauri` (Evolu's alone, `platform.ts`) or the user agent.
import type { NativeOs } from '@cinnabar/core';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './platform';
import type { ReportError } from './errors';

/** The shell's answer to `shell_offers`: its OS (Rust's `std::env::consts::OS`) and what that build compiled in. */
export interface ShellOffers {
  os: string;
  phraseStore: boolean;
  notifier: boolean;
  /** [UI-108] ADR 208: iOS's background wakes. */
  wakes: boolean;
  /** [UI-113] The diagnostic log: iOS's and, ADR 242's amendment decision 5, the Mac's. */
  log: boolean;
  /** [UI-81] ADR 219 amendment 2: the Mac's ask for the latest release, compiled in by the release build alone. */
  updateCheck: boolean;
  /** [UI-124] A task's address opens the app: the deep-link plugin. */
  links: boolean;
}

/** What this app runs in offers; a field joins it with its first reader (R-490). */
export interface Host {
  /** [SYNC-21] ADR 140: the phrase in the OS's keychain, through the shell's commands, that OS as its words name it ([UI-111]); none: in `localStorage`. */
  keychain: NativeOs | null;
  /** [UI-106] [UI-108] reminders the OS fires with the app closed, through the shell's notifications plugin: that OS, as its words name it; none in a browser ([UI-107]). */
  notifier: NativeOs | null;
  /** [UI-23] ADR 171: Join's scanner, where the web view offers a camera: a browser's, iOS's (ADR 207 decision 3, its usage string in `Info.ios.plist`); the Mac app shows codes, it doesn't scan them. */
  scanner: boolean;
  /** [UI-39] [UI-81] the service worker and the new versions it reports: a browser's; a native app is updated by its installer. */
  updates: boolean;
  /** [UI-81] ADR 219 amendment 2: the Mac app's release build asks the website for the latest release (`mac-updates.ts`). */
  macUpdates: boolean;
  /** [UI-40] ADR 148: asking the browser to keep the data; a native app's container is its own. */
  keeping: boolean;
  /** [UI-108] [UI-113] ADR 208: iOS's background wakes, where the shell's build offers them (the iOS app). */
  wakes: boolean;
  /** [UI-113] The diagnostic log, where the shell's build keeps one (iOS and the Mac, ADR 242's amendment decision 5). */
  log: boolean;
  /** [UI-91] The export's Save dialog, through the shell's `save_export` (the Mac app's build). */
  saveDialog: boolean;
  /** [UI-91] A page's `<a download>` reaches the person: a browser's, a desktop shell's; the iOS app's web view gives no sign that it honours one, so there the export trusts only the share sheet. */
  downloads: boolean;
  /** [DATA-13] ADR 230: one window of the app on this device, a native app's (a browser may have several tabs). */
  oneWindow: boolean;
  /** [UI-117] ADR 235 decision 7: a link opens through the shell's `open_link` (the system's browser or mail; a native app's web view opens no new window); else in a new tab. */
  shellLinks: boolean;
  /** [UI-124] ADR 250 decision 18: a task's address (`cinnabar://task/<id>`) opens the app, through the shell's deep-link plugin (`tauri-linker.ts`); in a browser, the page's own address is read instead. */
  links: boolean;
}

const shellOs = (os: string): 'macos' | 'ios' | 'other' => (os === 'macos' || os === 'ios' ? os : 'other');
/** The OS's name in the app's words (core's `NativeOs`), for a shell whose build offers a notifier or a keychain (`shell_offers` offers them only on macOS and iOS). */
const NATIVE_OS = { macos: 'macOS', ios: 'iOS', other: null } as const satisfies Record<
  ReturnType<typeof shellOs>,
  NativeOs | null
>;

/** The host from the shell's answer (none in a browser) and what the browser offers. */
export function hostOf(offers: ShellOffers | null, browser: { camera: boolean }): Host {
  if (!offers)
    return {
      keychain: null,
      notifier: null,
      scanner: browser.camera,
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
    };
  const os = shellOs(offers.os);
  return {
    keychain: offers.phraseStore ? NATIVE_OS[os] : null,
    notifier: offers.notifier ? NATIVE_OS[os] : null,
    scanner: os === 'ios' && browser.camera,
    updates: false,
    macUpdates: os === 'macos' && offers.updateCheck,
    keeping: false,
    wakes: offers.wakes,
    log: offers.log,
    saveDialog: os === 'macos',
    downloads: os !== 'ios',
    oneWindow: true, // a native app opens one window (`tauri.conf.json`), and nothing opens another
    shellLinks: os !== 'other', // `open_link` is compiled in where the commands are (`cfg(apple)`)
    links: offers.links,
  };
}

/** This launch's host: asks the shell, if there is one. */
export async function resolveHost(nav: Pick<Navigator, 'mediaDevices'>): Promise<Host> {
  const offers = isTauri ? await invoke<ShellOffers>('shell_offers') : null;
  return hostOf(offers, { camera: typeof nav.mediaDevices?.getUserMedia === 'function' });
}

/**
 * [UI-40] ADR 211 decision 2: a native app asks the OS to keep its web view's storage at each start, showing nothing,
 * whatever the answer (whether iOS honours it for an app's web view is unknown); a failure goes to the console. A
 * browser asks only when [UI-40] says (`keep-data.ts`).
 */
export function keepNativeStorage(
  host: Pick<Host, 'keeping'>,
  storage: Pick<StorageManager, 'persist'>,
  log: ReportError,
): void {
  if (host.keeping) return;
  storage.persist().then(
    () => undefined,
    (error: unknown) => log('asking to keep the data', error),
  );
}
