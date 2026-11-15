// R-443 ADR 207 decision 2: what this app runs in and what it offers, resolved once at launch. A native shell says
// what it has (`shell_offers`, src-tauri/src/lib.rs, answered from the cfgs that compile it in); a browser offers what
// a web page has. Every gate reads this, never `isTauri` (Evolu's alone, `platform.ts`) or the user agent.
import type { NotifyOs } from '@cinnabar/core';
import { invoke } from '@tauri-apps/api/core';
import { isTauri } from './platform';

type Shell = { kind: 'browser' } | { kind: 'tauri'; os: 'macos' | 'ios' | 'other' };

/** The shell's answer to `shell_offers`: its OS (Rust's `std::env::consts::OS`) and what that build compiled in. */
export interface ShellOffers {
  os: string;
  phraseStore: boolean;
  notifier: boolean;
}

export interface Host {
  shell: Shell;
  /** [SYNC-21] ADR 140: the phrase in the OS's keychain, through the shell's commands; else in `localStorage`. */
  keychain: boolean;
  /** [UI-106] [UI-108] reminders the OS fires with the app closed, through the shell's notifications plugin: that OS, as its words name it; none in a browser ([UI-107]). */
  notifier: NotifyOs | null;
  /** [UI-23] ADR 171: Join's scanner, where the web view offers a camera: a browser's, iOS's (ADR 207 decision 3, its usage string in `Info.ios.plist`); the Mac app shows codes, it doesn't scan them. */
  scanner: boolean;
  /** [UI-39] [UI-81] the service worker and the new versions it reports: a browser's; a native app is updated by its installer. */
  updates: boolean;
  /** [UI-40] ADR 148: asking the browser to keep the data; a native app's container is its own. */
  keeping: boolean;
}

const shellOs = (os: string): 'macos' | 'ios' | 'other' => (os === 'macos' || os === 'ios' ? os : 'other');
/** The OS's name in Settings' words, for a shell whose notifier its build offers (`shell_offers` offers one only on macOS and iOS). */
const NOTIFY_OS = { macos: 'macOS', ios: 'iOS', other: null } as const satisfies Record<ReturnType<typeof shellOs>, NotifyOs | null>;

/** The host from the shell's answer (none in a browser) and what the browser offers. */
export function hostOf(offers: ShellOffers | null, browser: { camera: boolean }): Host {
  if (!offers) return { shell: { kind: 'browser' }, keychain: false, notifier: null, scanner: browser.camera, updates: true, keeping: true };
  const os = shellOs(offers.os);
  return { shell: { kind: 'tauri', os }, keychain: offers.phraseStore, notifier: offers.notifier ? NOTIFY_OS[os] : null, scanner: os === 'ios' && browser.camera, updates: false, keeping: false };
}

/** This launch's host: asks the shell, if there is one. */
export async function resolveHost(nav: Pick<Navigator, 'mediaDevices'>): Promise<Host> {
  const offers = isTauri ? await invoke<ShellOffers>('shell_offers') : null;
  return hostOf(offers, { camera: typeof nav.mediaDevices?.getUserMedia === 'function' });
}
