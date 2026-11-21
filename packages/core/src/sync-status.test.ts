import type { SyncStatus } from '@cinnabar/storage/adapter';
import { describe, expect, it } from 'vitest';
import { LOST_GRACE_MS, syncShown, syncTitle } from './sync-status';

const RELAY = 'wss://sync.example.com';
const NOW = 1_000_000;
const timeOf = (at: number) => `t${at}`; // the app formats it (`formatStatusTime`)
const shown = (status: SyncStatus, o: { relay?: string | null; now?: number; paused?: boolean } = {}) =>
  syncShown({
    relay: o.relay === undefined ? RELAY : o.relay,
    paused: o.paused ?? false,
    status,
    now: o.now ?? NOW,
    timeOf,
  });

describe('what the sync status says (ADR 143)', () => {
  it('[UI-76] local only with no relay: a ring, no words beside it', () => {
    expect(shown({ state: 'none' }, { relay: null })).toMatchObject({
      tone: 'off',
      short: null,
      words: 'Sync is off: this device keeps its data to itself.',
    });
  });

  it('[UI-76] [UI-77] quiet while all is well: syncing (also before the engine reports, with a relay set), and synced, up to date since when', () => {
    expect(shown({ state: 'none' })).toMatchObject({ tone: 'syncing', short: null, words: 'Syncing…', upToDate: null });
    expect(shown({ state: 'syncing' })).toMatchObject({
      tone: 'syncing',
      short: null,
      words: 'Syncing…',
      upToDate: null,
    });
    const synced = shown({ state: 'synced', upToDateSince: NOW - 120_000 });
    expect(synced).toMatchObject({
      tone: 'synced',
      short: null,
      words: 'Synced.',
      upToDate: `Up to date since t${NOW - 120_000}.`,
    });
    expect(syncTitle(synced)).toBe(`Synced. Up to date since t${NOW - 120_000}.`);
  });

  it('[UI-76] a test may shorten the wait (`?lostGrace=`); without one it is 5 seconds', () => {
    const lost: SyncStatus = { state: 'lost', since: NOW - 500 };
    expect(syncShown({ relay: RELAY, paused: false, status: lost, now: NOW, timeOf, lostGraceMs: 500 }).tone).toBe(
      'attention',
    );
    expect(shown(lost)).toMatchObject({ tone: 'syncing', changesAt: NOW - 500 + LOST_GRACE_MS });
  });

  it('[UI-76] a lost connection reads as syncing for 5 seconds, then as the relay out of reach since it went, with what to check ([UI-77])', () => {
    const since = NOW - LOST_GRACE_MS + 1;
    const lost: SyncStatus = { state: 'lost', since };
    expect(shown(lost)).toMatchObject({ tone: 'syncing', short: null, words: 'Syncing…', changesAt: NOW + 1 });
    const later = shown(lost, { now: NOW + 1 });
    expect(later).toMatchObject({
      tone: 'attention',
      short: 'Can’t reach relay',
      words: `Can’t reach the relay since t${since}, or it refused this account.`,
      upToDate: null,
      changesAt: null,
      hint: 'Check the relay’s address, and that its list of owners includes this account’s owner id.',
    });
    expect(syncTitle(later)).toBe(`Can’t reach the relay since t${since}, or it refused this account.`);
  });

  it('[UI-76] a problem is named, in short beside the dot and in full, with no time (ADR 194); any other names its type; a skipped change says the rest syncs', () => {
    const failed = (problem: Extract<SyncStatus, { state: 'failed' }>['problem'], detail = 'X') =>
      shown({ state: 'failed', problem, detail });
    expect(failed('quota')).toMatchObject({
      tone: 'attention',
      short: 'Relay full',
      words: 'The relay holds as much as it allows for this account.',
    });
    expect(failed('version').short).toBe('Update needed');
    expect(failed('write-key').short).toBe('Changes refused');
    expect(failed('device-storage').short).toBe('Can’t store data');
    expect(failed('other', 'SyncFailed')).toMatchObject({
      short: 'Sync problem',
      words: 'Sync stopped with an error: SyncFailed.',
    });
    expect(syncTitle(failed('quota'))).toBe('The relay holds as much as it allows for this account.');
    expect(shown({ state: 'skipped', detail: 'ProtocolChangeTooLargeError' })).toMatchObject({
      tone: 'attention',
      short: 'Change skipped',
      words: 'One change couldn’t sync (ProtocolChangeTooLargeError); everything else does.',
      upToDate: null,
    });
  });

  it('[UI-76] every short form fits beside the footer\u2019s icons: 17 characters, about 91 of the 95 pixels there (ADR 143)', () => {
    const statuses: SyncStatus[] = [
      { state: 'lost', since: 0 },
      ...(['quota', 'version', 'write-key', 'device-storage', 'other'] as const).map((problem): SyncStatus => ({
        state: 'failed',
        problem,
        detail: 'SomeLongErrorTypeName',
      })),
      { state: 'skipped', detail: 'SomeLongErrorTypeName' },
    ];
    for (const status of statuses)
      expect(shown(status, { now: NOW + LOST_GRACE_MS }).short?.length).toBeLessThanOrEqual(17);
  });

  it('[UI-78] paused reads as paused whatever storage reports, with its words beside the ring; with no relay, local only', () => {
    for (const status of [
      { state: 'none' },
      { state: 'lost', since: 0 },
      { state: 'synced', upToDateSince: NOW },
    ] as const) {
      expect(shown(status, { paused: true })).toMatchObject({
        tone: 'paused',
        short: 'Sync paused',
        words: 'Sync is paused: changes made here are sent when you resume.',
        hint: null,
      });
    }
    expect(shown({ state: 'none' }, { paused: true, relay: null }).tone).toBe('off');
  });
});
