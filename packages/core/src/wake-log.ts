// [UI-113] The wake log (ADR 208's amendment): what this device's background wakes did, one entry per step, each layer
// writing its own, kept on this device by the shell as JSON lines. Its words, its tolerant reader, and Q133's line.
import { isRecord } from '@cinnabar/filter';
import { APP_DISPLAY_NAME } from './app-info';
import type { SyncStatus } from '@cinnabar/storage/adapter';
import { parsedJson } from './json';
import { problemWords } from './sync-status';

/**
 * The steps of a wake: the shell's (`asked`, `refused`, `woken`, `done`, `expired`, `failed`) or the page's (the rest).
 * The shell writes its own as literals; `tests/integration/wake-log-shell.test.ts` holds them to this list (R-493).
 */
export const WAKE_STEPS = [
  'asked',
  'refused',
  'woken',
  'heard',
  'synced',
  'unsynced',
  'local',
  'planned',
  'done',
  'expired',
  'failed',
] as const;
export type WakeStep = (typeof WAKE_STEPS)[number];

export interface WakeEntry {
  /** Milliseconds since the epoch. */
  at: number;
  step: WakeStep;
  /**
   * `synced`: the seconds it took; `refused`, `failed`: the reason; `heard`: `running`, or the seconds the app took to
   * start for a wake that launched it; `unsynced`: what sync was doing when the budget ran out (`syncAtBudget`).
   */
  detail?: string;
}

/** At most this many entries are kept and shown (the shell trims the file to it: its `LOG_LIMIT`, held to this by the same test). */
export const WAKE_LOG_LIMIT = 50;

/** [UI-108] How long a wake waits for sync before it plans with what it has, within iOS's 30 seconds. */
export const WAKE_SYNC_BUDGET_MS = 20_000;

const STEPS: Record<WakeStep, (detail: string) => string> = {
  asked: () => 'Asked iOS for a background wake',
  refused: (d) => `iOS refused a background wake: ${d}`,
  woken: () => `iOS woke ${APP_DISPLAY_NAME} in the background`,
  heard: (d) =>
    d === 'running'
      ? 'The app took the wake, already running'
      : d
        ? `The app started in ${d}\u00a0s and took the wake`
        : 'The app took the wake',
  synced: (d) => `Up to date with the relay after ${d}\u00a0s`, // a number and its unit never apart
  unsynced: (d) => `Not up to date after ${WAKE_SYNC_BUDGET_MS / 1000}\u00a0s${d ? `: ${d}` : ''}`,
  local: () => 'Not syncing, so nothing to wait for',
  planned: () => 'Reminders planned',
  done: () => 'Told iOS the wake is done',
  expired: () => 'iOS ended the wake before it was done',
  failed: (d) => `The wake failed: ${d}`,
};

const isStep = (v: unknown): v is WakeStep => typeof v === 'string' && Object.hasOwn(STEPS, v);

/** The kept log (the shell's JSON lines, `{ at, step, detail? }`), oldest first: a line that isn't an entry is passed over (lesson 6), and only the last `WAKE_LOG_LIMIT` count. */
export function readWakeLog(text: string): WakeEntry[] {
  const entries = text.split('\n').flatMap((line): WakeEntry[] => {
    const v = parsedJson(line)?.value;
    if (!isRecord(v) || typeof v.at !== 'number' || !Number.isFinite(v.at) || !isStep(v.step)) return [];
    return [{ at: v.at, step: v.step, ...(typeof v.detail === 'string' ? { detail: v.detail } : {}) }];
  });
  return entries.slice(-WAKE_LOG_LIMIT);
}

/** [UI-113] An entry as Settings shows it, its time in the app's words (`timeOf`, the sync status's). */
export const wakeLine = (entry: WakeEntry, timeOf: (at: number) => string): string =>
  `${timeOf(entry.at)} · ${STEPS[entry.step](entry.detail ?? '')}`;

/**
 * [UI-113] What sync was doing when a wake's budget ran out, for `unsynced`'s line: so a slow wake says whether it never
 * reached the relay, was still exchanging, or was reached but brought nothing since the wake began (`since`).
 */
export function syncAtBudget(status: SyncStatus | null, since: number): string {
  if (status === null) return 'not connected yet';
  switch (status.state) {
    case 'none':
      return 'not connected yet';
    case 'syncing':
    case 'skipped':
      return 'still syncing';
    case 'synced':
      return status.upToDateSince >= since ? 'up to date' : 'connected, but no exchange since the wake';
    case 'lost':
      return 'the connection was lost';
    case 'failed':
      return `sync failed: ${problemWords(status.problem, status.detail).short}`;
  }
}

/** [UI-108] The seconds a sync took, as `synced` keeps them: one decimal. */
export const syncSeconds = (ms: number): string => (Math.round(ms / 100) / 10).toFixed(1);

export const WAKE_WORDS = {
  /** [UI-106] Q133, D173. */
  line: `Reminders added on other devices reach this device when iOS lets ${APP_DISPLAY_NAME} refresh in the background, or when you open it.`,
  heading: 'Background wakes',
  none: 'No wakes yet.',
  copied: 'Background wakes copied.',
} as const;
