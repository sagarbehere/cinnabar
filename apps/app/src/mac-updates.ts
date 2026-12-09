// [UI-81] ADR 219 amendment 2: the Mac app's release build asks the website for the latest release's version (the shell's
// `latest_version`, compiled in only with its `update-check` feature), and reports a newer one as a new version to
// download. It asks once switched on (ADR 254 decision 5: the person's *Check for updates*, read once an account is open,
// so never before), every 6 hours while the window is shown, and when the window is shown again once 6 hours have
// passed since it last asked; a failed ask (offline, the address down) is logged and tried at the next one. Switched
// off, it asks nothing and a version it had told of is told as gone.
import { APP_VERSION } from '@cinnabar/core/app-info';
import {
  macDownloadPage,
  macLatestAddress,
  logLines,
  updateOutcome,
  type LogLine,
  type NewVersion,
  type UpdateOutcome,
} from '@cinnabar/core';
import { failureKind } from '@cinnabar/storage/failure-words';
import { MAC_UPDATE_CHECK_MS, whileShown, type ShownLife, type Timers } from '@cinnabar/ui/logic';
import type { Host } from './host';
import type { AppUpdates } from './service-worker';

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
  /** A failed ask, to the console: its line is the check's (`noted`, ADR 243 decision 3). */
  log: (what: 'asking for the latest release failed', error: unknown) => void;
  /** [UI-113] ADR 243 decision 7: the check's line, where a log is kept: its first answer, then each change. */
  noted: ((line: LogLine) => void) | null;
}

/**
 * `run` every 6 hours while the window is shown, from the first call of what it returns (the first ask, which waits for
 * the switch: not from the launch); later calls change nothing.
 */
function sixHourly(d: Pick<MacUpdateDeps, 'timers' | 'life'>, run: () => void): () => void {
  let started = false;
  return () => {
    if (started) return;
    started = true;
    whileShown({ timers: d.timers, life: d.life, everyMs: MAC_UPDATE_CHECK_MS, run });
  };
}

export function startMacUpdates(host: Pick<Host, 'macUpdates'>, d: MacUpdateDeps): AppUpdates | null {
  const website = d.website;
  if (!host.macUpdates || !website) return null;
  const listeners: ((next: NewVersion | null) => void)[] = [];
  let on = false; // nothing is asked until the person's switch is read
  let known: Extract<NewVersion, { kind: 'download' }> | null = null;
  let askedAt: number | null = null;
  let asking = false;
  let lastNoted: string | null = null;
  const note = (o: UpdateOutcome) => {
    const line = logLines.update(o);
    if (line.detail === lastNoted) return;
    lastNoted = line.detail ?? null;
    d.noted?.(line);
  };
  const ask = () => {
    if (asking || !on) return;
    asking = true;
    askedAt = d.now();
    d.latest(macLatestAddress(website)).then(
      (answer) => {
        asking = false;
        const outcome = updateOutcome(answer, APP_VERSION);
        note(outcome);
        if (outcome.kind !== 'newer' || known?.version === outcome.version) return;
        known = { kind: 'download', version: outcome.version };
        for (const listener of listeners) listener(known);
      },
      (error: unknown) => {
        asking = false;
        d.log('asking for the latest release failed', error); // offline, most often: the next ask tries again
        note({ kind: 'failed', failure: failureKind(error) });
      },
    );
  };
  const tick = sixHourly(d, () => {
    if (askedAt === null || d.now() - askedAt >= MAC_UPDATE_CHECK_MS) ask(); // shown again within 6 hours: not yet
  });
  return {
    onWaiting: (listener) => {
      listeners.push(listener);
      if (known) listener(known);
    },
    apply: () => d.open(macDownloadPage(website)),
    switchTo: (next) => {
      if (next === on) return; // told again what it is (another value of this device changed): nothing to ask
      on = next;
      if (on) {
        tick();
        return ask(); // at once: the launch's ask, or the switch turned on again
      }
      if (known === null) return;
      known = null;
      for (const listener of listeners) listener(null);
    },
  };
}
