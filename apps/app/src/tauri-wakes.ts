// [UI-108] [UI-113] ADR 208: iOS's background wakes, through the shell's commands (`src-tauri/src/background.rs`): asking
// for one, taking one iOS gave, saying it is done, and the wake log. Only where the host offers them: the iOS app.
import type { WakeStep } from '@cinnabar/core';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { Host } from './host';

/** What the page asks of the shell about wakes. */
export interface WakeShell {
  /** Asks iOS for a wake, no earlier than an hour ahead; the shell logs iOS's answer. */
  ask: () => Promise<void>;
  /** Whether a wake waits for the page, which takes it now (true once per wake). */
  take: () => Promise<boolean>;
  /** Tells iOS the wake is over, and asks for the next. */
  done: (success: boolean) => Promise<void>;
  log: (step: WakeStep, detail?: string) => Promise<void>;
  /** The log's text, as the shell keeps it (core's `readWakeLog` reads it). */
  read: () => Promise<string>;
  /** How long this page has been up, in milliseconds: for a wake that launched the app, its start-up time. */
  upMs: () => number;
  /** Calls `listener` when iOS wakes the app while the page runs. */
  onWake: (listener: () => void) => Promise<void>;
}

const tauriWakes = (): WakeShell => ({
  ask: () => invoke<void>('ask_wake'),
  take: () => invoke<boolean>('take_wake'),
  done: (success) => invoke<void>('wake_done', { success }),
  log: (step, detail) => invoke<void>('log_wake', { step, detail: detail ?? null }),
  read: () => invoke<string>('read_wake_log'),
  upMs: () => performance.now(),
  onWake: async (listener) => void (await listen('background-wake', listener)),
});

/** This device's wakes: the shell's, where the host offers them (R-443); none elsewhere. */
export const deviceWakes = (host: Pick<Host, 'wakes'>): WakeShell | null => (host.wakes ? tauriWakes() : null);
