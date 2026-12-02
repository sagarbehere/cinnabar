// Development and end-to-end test hook (dev builds only): `?wakes=memory` gives the page a wake log kept in memory, as
// the iOS shell keeps one in a file (`src-tauri/src/background.rs`), so Help → Diagnostics ([UI-116]) shows in a browser.
// The log starts with a build's start and one background wake that ran through; iOS never wakes this page, so nothing
// else in it is a wake.
import {
  startedDetail,
  type DeviceFacts,
  type LogDetail,
  type LogLine,
  type WakeEntry,
  type WakeStep,
} from '@cinnabar/core';
import { reportLogFailure } from './errors';
import type { DiagnosticLog, WakeShell } from './tauri-wakes';

/** A wake that ran through, a minute before the page loaded, as the shell and the page write it. */
function ranThrough(now: number): WakeEntry[] {
  const t = now - 60_000;
  return [
    { at: t - 5_000, step: 'started', detail: '1' },
    { at: t, step: 'woken', detail: 'refresh;29.8' },
    { at: t, step: 'heard', detail: '5.0' },
    { at: t + 700, step: 'synced', detail: '0.7' },
    { at: t + 1_000, step: 'planned' },
    { at: t + 1_100, step: 'done' },
  ];
}

const FACTS: DeviceFacts = { os: 'iOS', build: '1', system: 'Version 0 (Build dev)', model: 'a browser' };

/**
 * A diagnostic log in memory, as the shell keeps one, starting empty: the page's lines as written (`written`), each with
 * its time by `now`; `fails`, asked at each write, makes it fail as a full disk would; `onLine` hears each line as it is
 * written. The tests' log, and `memoryWakes`' base.
 */
export function memoryLog(o: { now?: () => number; fails?: () => boolean; onLine?: (line: LogLine) => void } = {}) {
  const now = o.now ?? (() => 0); // a test's lines, timed only where it asks
  const written: LogLine[] = [];
  let entries: WakeEntry[] = [];
  let started: Promise<DeviceFacts> | null = null;
  const add = (lines: readonly { step: WakeStep; detail?: LogDetail | undefined }[]) => {
    if (o.fails?.()) return Promise.reject(new Error('disk full'));
    for (const { step, detail } of lines) entries.push({ at: now(), step, ...(detail ? { detail } : {}) });
    return Promise.resolve();
  };
  const write = (lines: readonly LogLine[]) => {
    const done = add(lines);
    for (const line of lines) {
      if (!o.fails?.()) written.push(line);
      o.onLine?.(line);
    }
    return done;
  };
  const log: DiagnosticLog = {
    log: (line) => write([line]),
    note: (line) => void write([line]).catch(reportLogFailure),
    logTogether: write,
    started: () => (started ??= add([{ step: 'started', detail: startedDetail(FACTS) }]).then(() => FACTS)),
    detailed: () => undefined,
    read: () => Promise.resolve(entries.map((e) => JSON.stringify(e)).join('\n')),
    clear: () => {
      entries = [];
      return Promise.resolve();
    },
  };
  return { ...log, written, seed: (e: readonly WakeEntry[]) => void (entries = [...e]) };
}

/** A wake log in memory, as the iOS shell keeps one, its lines at `now`: the dev hook's, and the store tests'. */
export function memoryWakes(now: () => number): WakeShell {
  const { written: _written, seed, ...log } = memoryLog({ now });
  seed(ranThrough(now()));
  return {
    ...log,
    ask: () => Promise.resolve(),
    done: () => Promise.resolve(),
    alive: () => Promise.resolve(),
    upMs: () => performance.now(),
    onWake: () => Promise.resolve(),
    onEnded: () => Promise.resolve(),
    deviceState: () => Promise.resolve(''),
  };
}

let shell: WakeShell | null = null;

/** `?wakes=memory`: the one wake log in memory, for this page, its lines at `now`; null without it, and in a production build. */
export function devWakes(now: () => number): WakeShell | null {
  if (!import.meta.env.DEV) return null;
  if (new URLSearchParams(location.search).get('wakes') !== 'memory') return null;
  return (shell ??= memoryWakes(now));
}
