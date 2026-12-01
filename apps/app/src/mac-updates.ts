// [UI-81] ADR 219 amendment 2: the Mac app's release build asks the website for the latest release's version (the shell's
// `latest_version`, compiled in only with its `update-check` feature), and reports a newer one as a new version to
// download. It asks at launch, every 6 hours while the window is shown, and when the window is shown again once 6 hours
// have passed since it last asked; a failed ask (offline, the address down) is logged and tried at the next one.
import { APP_VERSION } from '@cinnabar/core/app-info';
import { isNewerVersion, macDownloadPage, macLatestAddress, type NewVersion } from '@cinnabar/core';
import { MAC_UPDATE_CHECK_MS, whileShown, type ShownLife, type Timers } from '@cinnabar/ui/logic';
import type { Host } from './host';
import type { AppUpdates } from './service-worker';
import type { ReportError } from './errors';

export interface MacUpdateDeps {
  timers: Timers;
  life: ShownLife;
  /** The clock asks are spaced by (`timerNow`). */
  now: () => number;
  /** The project's website (`project-links.json`); a fork with none never asks. */
  website: string | null;
  /** The shell's ask: the version the address gave, or a rejection saying why not. */
  latest: (address: string) => Promise<string>;
  /** Opens an address in the system's browser (`linkOpener`). */
  open: (url: string) => Promise<void>;
  /** A failed ask (`reportError`). */
  log: ReportError;
}

export function startMacUpdates(host: Pick<Host, 'macUpdates'>, d: MacUpdateDeps): AppUpdates | null {
  const website = d.website;
  if (!host.macUpdates || !website) return null;
  const listeners: ((next: NewVersion) => void)[] = [];
  let known: Extract<NewVersion, { kind: 'download' }> | null = null;
  let askedAt: number | null = null;
  let asking = false;
  const ask = () => {
    if (asking) return;
    asking = true;
    askedAt = d.now();
    d.latest(macLatestAddress(website)).then(
      (answer) => {
        asking = false;
        const version = answer.trim();
        if (!isNewerVersion(version, APP_VERSION)) return;
        if (known?.version === version) return;
        known = { kind: 'download', version };
        for (const listener of listeners) listener(known);
      },
      (error: unknown) => {
        asking = false;
        d.log('asking for the latest release failed', error); // offline, most often: the next ask tries again
      },
    );
  };
  ask(); // at launch
  whileShown({
    timers: d.timers,
    life: d.life,
    everyMs: MAC_UPDATE_CHECK_MS,
    run: () => {
      if (askedAt === null || d.now() - askedAt >= MAC_UPDATE_CHECK_MS) ask(); // shown again within 6 hours: not yet
    },
  });
  return {
    onWaiting: (listener) => {
      listeners.push(listener);
      if (known) listener(known);
    },
    apply: () => d.open(macDownloadPage(website)),
  };
}
