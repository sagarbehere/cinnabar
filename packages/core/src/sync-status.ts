// [UI-76] [UI-77] What the sync status says (ADR 137 decision 6, ADR 142, ADR 143): from storage's `SyncStatus`,
// this device's relay and the time, the dot's look and its words. The app formats a status's time (`timeOf`, ADR 194).
import { instantOf } from '@cinnabar/filter';
import type { SyncProblem, SyncStatus } from '@cinnabar/storage/adapter';

/** [UI-76] ADR 143 decision 3: a connection lost for less than this reads as syncing. */
export const LOST_GRACE_MS = 5000;

/** [UI-76] The dot's look: a ring while not syncing, filled while it does, amber when the person needs to know. */
export type SyncTone = 'off' | 'paused' | 'syncing' | 'synced' | 'attention';

export interface SyncShown {
  tone: SyncTone;
  /** Beside the dot, or null while all is well (ADR 143 decision 1); short enough to fit beside the footer's icons. */
  short: string | null;
  /** The full words: the dot's tooltip and name, and Settings → Sync's status. */
  words: string;
  /** [UI-77] "Up to date since 09:14.", while synced (ADR 194): Settings → Sync's note, and in the tooltip after the words. */
  upToDate: string | null;
  /** [UI-77] What to check, under the status in Settings → Sync. */
  hint: string | null;
  /** When the words next change by time alone (a lost connection's wait ending), or null. */
  changesAt: number | null;
}

const lostWords = (since: string) => `Can’t reach the relay since ${since}, or it refused this account.`;
const LOST_HINT = 'Check the relay’s address, and that its list of owners includes this account’s owner id.';

const PROBLEMS: Record<Exclude<SyncProblem, 'other'>, { short: string; words: string }> = {
  quota: { short: 'Relay full', words: 'The relay holds as much as it allows for this account.' },
  version: { short: 'Update needed', words: 'This app and the relay sync differently: update whichever is older.' },
  'write-key': {
    short: 'Changes refused',
    words: 'The relay refused this device’s changes: it holds another key for this account.',
  },
  'device-storage': {
    short: 'Can’t store data',
    words: 'Couldn’t store the changes from the relay: this device may be out of space.',
  },
};
/** [UI-76] What stopped syncing, short and in full; the wake log names it by its short words too ([UI-113]). */
export const problemWords = (problem: SyncProblem, detail: string) =>
  problem === 'other' ? { short: 'Sync problem', words: `Sync stopped with an error: ${detail}.` } : PROBLEMS[problem];

/**
 * [UI-76] What the status shows: local only with no relay; paused ([UI-78]); syncing while it connects or before Evolu reports it
 * (`none` with a relay), and while a lost connection is younger than `LOST_GRACE_MS`; synced; can't reach the relay
 * (lost, refused or offline alike, ADR 142, ADR 143); the problem that stopped it; or a change skipped.
 */
export function syncShown(o: {
  relay: string | null;
  paused: boolean;
  status: SyncStatus;
  now: number;
  timeOf: (at: number) => string;
  lostGraceMs?: number;
}): SyncShown {
  const shown = (tone: SyncTone, words: string, more: Partial<SyncShown> = {}): SyncShown => ({
    tone,
    words,
    short: null,
    upToDate: null,
    hint: null,
    changesAt: null,
    ...more,
  });
  const { status } = o;
  if (o.relay === null) return shown('off', 'Sync is off: this device keeps its data to itself.');
  if (o.paused)
    return shown('paused', 'Sync is paused: changes made here are sent when you resume.', { short: 'Sync paused' }); // [UI-78]
  // ADR 194 decision 5: only synced and a lost connection name a time; the others say what is true now.
  switch (status.state) {
    case 'none':
    case 'syncing':
      return shown('syncing', 'Syncing…');
    case 'synced':
      return shown('synced', 'Synced.', { upToDate: `Up to date since ${o.timeOf(status.upToDateSince)}.` });
    case 'lost': {
      const showsAt = status.since + (o.lostGraceMs ?? LOST_GRACE_MS); // a test shortens it (`?lostGrace=`)
      if (o.now < showsAt) return shown('syncing', 'Syncing…', { changesAt: showsAt });
      return shown('attention', lostWords(o.timeOf(status.since)), { short: 'Can’t reach relay', hint: LOST_HINT });
    }
    case 'skipped':
      return shown('attention', `One change couldn’t sync (${status.detail}); everything else does.`, {
        short: 'Change skipped',
      });
    case 'failed': {
      const { short, words } = problemWords(status.problem, status.detail);
      return shown('attention', words, { short });
    }
  }
}

/**
 * [AGENT-36] The agent's sync as `get_context` tells it: the app's status for it (never paused: the agent has no such
 * switch), its words with since when, each time an instant; `upToDate` while the status shows synced.
 */
export function agentSync(o: { relay: string; status: SyncStatus; now: number }): { upToDate: boolean; words: string } {
  const s = syncShown({ ...o, paused: false, timeOf: instantOf });
  return { upToDate: s.tone === 'synced', words: syncTitle(s) };
}

/** [UI-76] The dot's tooltip and accessible name: the words, and while synced, since when it is up to date. */
export const syncTitle = (s: SyncShown): string => (s.upToDate ? `${s.words} ${s.upToDate}` : s.words);

/** [UI-77] Under the owner id in Settings → Sync. */
export const OWNER_ID_NOTE =
  'A relay with a list of owners needs this id added. It names this account to the relay and reveals nothing of the recovery phrase.';

/** [UI-77] The toast after *Copy owner id*. */
export const OWNER_ID_COPIED = 'Owner id copied.';

/** [UI-79] Removing sync from this device asks this first (ADR 145). */
export const REMOVE_SYNC_QUESTION = {
  title: 'Remove sync from this device?',
  message:
    'This device forgets the relay and stops sending and receiving changes. Its data stays here. To sync again, set up sync with the relay.',
  remove: 'Remove sync',
} as const;

/** [UI-79] The toast once it is removed. */
export const SYNC_REMOVED = 'Removed sync from this device. Its data stays here.';
