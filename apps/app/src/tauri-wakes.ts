// [UI-108] [UI-113] ADR 208: iOS's background wakes, through the shell's commands (`src-tauri/src/background.rs`): asking
// for one, running one iOS gave (ADR 231: the shell calls the page's wake function as its own script), saying it is done;
// only where the host offers them, the iOS app. And the diagnostic log (`src-tauri/src/diagnostic_log.rs`), kept on iOS
// and, ADR 242's amendment decision 5, on the Mac.
import {
  readDeviceFacts,
  startedDetail,
  type DeviceFacts,
  type LogDetail,
  type LogLine,
  type WakeStep,
} from '@cinnabar/core';
import { reportLogFailure } from './errors';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { setDetailedTiming } from '@cinnabar/storage/evolu/web';
import type { Host } from './host';

/** A wake iOS gave: the shell's id for it, and how long ago iOS woke the app for it. */
export interface TakenWake {
  id: number;
  ageMs: number;
}

/**
 * ADR 231: the page's wake function, which the shell's script finds on the window and awaits (`PAGE_WAKE` in
 * `background.rs`, held to this by `tests/integration/wake-log-shell.test.ts`).
 */
export const PAGE_WAKE = 'cinnabarWake';

/** [UI-113] What the page asks of the shell about the diagnostic log: kept on iOS and the Mac. */
export interface DiagnosticLog {
  /** [UI-113] ADR 232 decision 7: a whole line, core's (`logLines`, a held line's count), its step and detail paired there. */
  log: (line: LogLine) => Promise<void>;
  /** [UI-113] A line written with nothing waiting on it: a failed write goes to the console (`reportLogFailure`). */
  note: (line: LogLine) => void;
  /** [UI-113] ADR 224's amendment: lines written one after another, none of another write between them (a slow job's with its stages). */
  logTogether: (lines: readonly LogLine[]) => Promise<void>;
  /**
   * [UI-113] ADR 232 decision 2: the start's line, "Cinnabar build N started", written once a page, first in the log's
   * order, so what the start writes comes after it; resolves with this build's number, the system and the model (null
   * if they don't read), the same answer to every ask.
   */
  started: () => Promise<DeviceFacts | null>;
  /** [UI-113] ADR 232 decision 5: *Detailed timing* applied at once: the measure's contexts and Evolu's events. */
  detailed: (on: boolean) => void;
  /** The log's text, as the shell keeps it (core's `readWakeLog` reads it). */
  read: () => Promise<string>;
  /** [UI-113] *Clear*: the log emptied. */
  clear: () => Promise<void>;
}

/** What the page asks of the shell about wakes, beside the log they write to (iOS). */
export interface WakeShell extends DiagnosticLog {
  /** Asks iOS for a wake, 15 minutes ahead at the earliest, unless one is pending; the shell logs iOS's answer. */
  ask: () => Promise<void>;
  /** Tells iOS the wake `id` is over (the next was asked for as it began); nothing when it is no longer the one kept. */
  done: (id: number, success: boolean) => Promise<void>;
  /** [UI-113] ADR 232 decision 3: the page runs during wake `id` (the shell keeps when it last heard). */
  alive: (id: number) => Promise<void>;
  /** How long this page has been up, in milliseconds (since it loaded: a reload starts it again). */
  upMs: () => number;
  /**
   * ADR 231: `listener` runs each wake iOS gives, called by the shell, which holds its call until the returned promise
   * settles (so iOS may keep the page running for the wake); a wake already waiting as the page starts is called at once.
   */
  onWake: (listener: (wake: TakenWake) => Promise<void>) => Promise<void>;
  /** ADR 208's second amendment: calls `listener` with a wake's id when iOS has ended it before the page said it was done. */
  onEnded: (listener: (id: number) => void) => Promise<void>;
  /** [UI-113] ADR 224 decision 1: Low Power Mode, the thermal state and data protection's, in the log's words. */
  deviceState: () => Promise<string>;
}

/**
 * [UI-113] Every write to the one log, in order: each waits for the one before it, so a group of lines is never split by
 * another write. A write's failure is its caller's to report, through the promise it is given; the chain only waits for it.
 */
let written: Promise<unknown> = Promise.resolve();
function inChain<T>(job: () => Promise<T>): Promise<T> {
  const run = written.then(job);
  written = run.then(
    () => undefined,
    () => undefined, // reported by the caller of `run`
  );
  return run;
}
/** ADR 232 decision 2: one write for the group. */
const write = (lines: readonly { step: WakeStep; detail?: LogDetail | undefined }[]) =>
  invoke<void>('log_wake_lines', { lines: lines.map(({ step, detail }) => ({ step, detail: detail ?? null })) });
/** [UI-113] ADR 232 decision 2: the page's one start line, written by the first to ask (the app's start, before storage). */
let startLine: Promise<DeviceFacts | null> | null = null;
const inOrder = (lines: readonly { step: WakeStep; detail?: LogDetail | undefined }[]): Promise<void> =>
  inChain(() => write(lines));

const tauriLog = (): DiagnosticLog => ({
  detailed: setDetailedTiming,
  log: (line) => inOrder([line]),
  note: (line) => void inOrder([line]).catch(reportLogFailure),
  logTogether: inOrder,
  started: () =>
    (startLine ??= inChain(async () => {
      const facts = readDeviceFacts(await invoke<unknown>('device_facts'));
      await write([{ step: 'started', detail: startedDetail(facts) }]);
      return facts;
    })),
  read: () => invoke<string>('read_wake_log'),
  clear: () => invoke<void>('clear_wake_log'),
});

const tauriWakes = (log: DiagnosticLog): WakeShell => ({
  ...log,
  ask: () => invoke<void>('ask_wake'),
  done: (id, success) => invoke<void>('wake_done', { id, success }),
  alive: (id) => invoke<void>('wake_alive', { id }),
  upMs: () => performance.now(),
  onWake: (listener) => {
    Object.assign(window, { [PAGE_WAKE]: (id: number, ageMs: number) => listener({ id, ageMs }) });
    return invoke<void>('request_wake'); // in place now: a wake waiting for it is called
  },
  onEnded: async (listener) => void (await listen<number>('background-wake-ended', (e) => listener(e.payload))),
  deviceState: () => invoke<string>('device_state'),
});

let theLog: DiagnosticLog | null = null;
let theShell: WakeShell | null = null;
/**
 * [UI-113] This device's diagnostic log: the shell's, where the host keeps one (iOS, the Mac); none elsewhere. One a page,
 * the same to every caller (the store, the trace, the stuck check and the wakes write one log through it), so its
 * writes keep their order and the start's line is written once.
 */
export const deviceLog = (host: Pick<Host, 'log'>): DiagnosticLog | null => (host.log ? (theLog ??= tauriLog()) : null);
/** This device's wakes: the shell's, where the host offers them (iOS), on its log; none elsewhere. */
export const deviceWakes = (host: Pick<Host, 'wakes' | 'log'>): WakeShell | null => {
  const log = deviceLog(host);
  return host.wakes && log ? (theShell ??= tauriWakes(log)) : null;
};
