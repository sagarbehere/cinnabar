// [UI-76] [UI-77] What the sync status says (ADR 137 decision 6, ADR 142, ADR 143): from storage's `SyncStatus`,
// this device's relay and the time, the dot's look and its words. The app formats how long ago (`ago`, [UI-05]).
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
  /** "Last synced 5m ago.", when it has synced and isn't synced now. */
  lastSynced: string | null;
  /** [UI-77] What to check, under the status in Settings → Sync. */
  hint: string | null;
  /** When the words next change by time alone (a lost connection's wait ending), or null. */
  changesAt: number | null;
}

const LOST = { short: 'Can’t reach relay', words: 'Can’t reach the relay, or it refused this account.' };
const LOST_HINT = 'Check the relay’s address, and that its list of owners includes this account’s owner id.';

const PROBLEMS: Record<Exclude<SyncProblem, 'other'>, { short: string; words: string }> = {
  quota: { short: 'Relay full', words: 'The relay holds as much as it allows for this account.' },
  version: { short: 'Update needed', words: 'This app and the relay sync differently: update whichever is older.' },
  'write-key': { short: 'Changes refused', words: 'The relay refused this device’s changes: it holds another key for this account.' },
  'device-storage': { short: 'Can’t store data', words: 'Couldn’t store the changes from the relay: this device may be out of space.' },
};
const problemWords = (problem: SyncProblem, detail: string) =>
  problem === 'other' ? { short: 'Sync problem', words: `Sync stopped with an error: ${detail}.` } : PROBLEMS[problem];

/**
 * [UI-76] What the status shows: local only with no relay; paused ([UI-78]); syncing while it connects or before Evolu reports it
 * (`none` with a relay), and while a lost connection is younger than `LOST_GRACE_MS`; synced; can't reach the relay
 * (lost, refused or offline alike, ADR 142, ADR 143); the problem that stopped it; or a change skipped.
 */
export function syncShown(o: { relay: string | null; paused: boolean; status: SyncStatus; now: number; ago: (at: number) => string; lostGraceMs?: number }): SyncShown {
  const shown = (tone: SyncTone, words: string, more: Partial<SyncShown> = {}): SyncShown =>
    ({ tone, words, short: null, lastSynced: null, hint: null, changesAt: null, ...more });
  const { status } = o;
  if (o.relay === null) return shown('off', 'Sync is off: this device keeps its data to itself.');
  if (o.paused) return shown('paused', 'Sync is paused: changes made here are sent when you resume.', { short: 'Sync paused' }); // [UI-78]
  if (status.state === 'none') return shown('syncing', 'Syncing…');
  const lastSynced = status.syncedAt === null ? null : `Last synced ${o.ago(status.syncedAt)}.`;
  switch (status.state) {
    case 'synced':
      return shown('synced', status.syncedAt === null ? 'Synced' : `Synced ${o.ago(status.syncedAt)}`);
    case 'syncing':
      return shown('syncing', 'Syncing…', { lastSynced });
    case 'lost': {
      const showsAt = status.since + (o.lostGraceMs ?? LOST_GRACE_MS); // a test shortens it (`?lostGrace=`)
      if (o.now < showsAt) return shown('syncing', 'Syncing…', { lastSynced, changesAt: showsAt });
      return shown('attention', LOST.words, { short: LOST.short, lastSynced, hint: LOST_HINT });
    }
    case 'skipped':
      return shown('attention', `One change couldn’t sync (${status.detail}); everything else does.`, { short: 'Change skipped', lastSynced });
    case 'failed': {
      const { short, words } = problemWords(status.problem, status.detail);
      return shown('attention', words, { short, lastSynced });
    }
  }
}

/** [UI-76] The dot's tooltip and accessible name: the words, and when it last synced. */
export const syncTitle = (s: SyncShown): string => (s.lastSynced ? `${s.words} ${s.lastSynced}` : s.words);

/** [UI-77] Under the owner id in Settings → Sync. */
export const OWNER_ID_NOTE = 'A relay with a list of owners needs this id added. It names this account to the relay and reveals nothing of the recovery phrase.';

/** [UI-77] The toast after *Copy owner id*. */
export const OWNER_ID_COPIED = 'Owner id copied.';

/** [UI-79] Removing sync from this device asks this first (ADR 145). */
export const REMOVE_SYNC_QUESTION = {
  title: 'Remove sync from this device?',
  message: 'This device forgets the relay and stops sending and receiving changes. Its data stays here. To sync again, set up sync with the relay.',
  remove: 'Remove sync',
} as const;

/** [UI-79] The toast once it is removed. */
export const SYNC_REMOVED = 'Removed sync from this device. Its data stays here.';
