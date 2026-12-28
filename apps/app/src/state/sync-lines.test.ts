// [UI-113] ADR 243 decisions 4, 6 and 13: sync's changes, the person's sync actions, the start's times and the account's
// size, as the diagnostic log's lines, through the store.
import { readWakeLog, type WakeEntry } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryWakes } from '../dev-wakes';
import { errorsTo } from '../errors';
import type { AppOptions } from '../store-options';
import { createTestStore, fakePage, testAccount } from './testing';

const RELAY = 'wss://sync.example.com';

afterEach(() => {
  errorsTo(null);
  vi.useRealTimers();
});

/** A store over a log in memory; `relay` and `paused` as the account was opened; `sinceLoad` the page's age. */
async function logged(
  o: { relay?: string | null; paused?: boolean; sinceLoad?: () => number; life?: AppOptions['life'] } = {},
) {
  const wakes = memoryWakes(() => Date.now());
  const showings: (() => void)[] = [];
  const account = testAccount({ relay: o.relay ?? null, paused: o.paused ?? false });
  const localState = createMemoryLocalState(o.relay ? { sync: { relay: o.relay, paused: o.paused ?? false } } : {});
  const t = await createTestStore({
    log: wakes,
    account,
    localState,
    startTimes: {
      sinceLoad: o.sinceLoad ?? (() => 1_000),
      storageMs: 400,
      onShown: (listener) => void showings.push(listener),
    },
    ...(o.life ? { life: o.life } : {}),
  });
  await t.store.testing.idle();
  const lines = async (step: WakeEntry['step']) =>
    readWakeLog(await wakes.read())
      .filter((e) => e.step === step)
      .map((e) => e.detail);
  return { ...t, account, lines, show: () => showings.forEach((l) => l()) };
}

describe('sync, the start and the account in the diagnostic log (ADR 243)', () => {
  it('[UI-113] [UI-76] a connection lost within its grace writes nothing; past it, a line; up to date again, a line', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const t = await logged({ relay: RELAY });
    t.account.report({ state: 'synced', upToDateSince: Date.now() });
    const startLines = await t.lines('connection'); // the start's own, up to date
    t.account.report({ state: 'lost', since: Date.now() });
    vi.advanceTimersByTime(2_000);
    t.account.report({ state: 'synced', upToDateSince: Date.now() }); // an unlock's reconnect
    expect(await t.lines('connection')).toEqual(startLines);
    t.account.report({ state: 'lost', since: Date.now() });
    vi.advanceTimersByTime(5_000); // the grace ends by its timer
    vi.advanceTimersByTime(235_000);
    t.account.report({ state: 'synced', upToDateSince: Date.now() });
    expect((await t.lines('connection')).slice(startLines.length)).toEqual([
      'Sync: the connection was lost',
      'Sync: up to date again after 4 min',
    ]);
  });

  it('[UI-113] the person’s sync actions write their lines from the command; a start writes none of them', async () => {
    const t = await logged({ relay: RELAY });
    expect(await t.lines('connection')).toEqual([]); // nothing reported yet, and no action
    await t.store.runControl('sync.pause', {});
    await t.store.runControl('sync.resume', {});
    await t.store.runControl('sync.pause', {}); // again within the minute: each the person's, each written
    await t.store.runControl('sync.resume', {});
    await t.store.run('sync.remove');
    await t.store.sync.actions.removeSync();
    const fresh = await logged();
    await fresh.store.run('sync.setUp');
    fresh.store.sync.actions.choose('sync');
    fresh.store.sync.actions.checkRelay(RELAY);
    await fresh.store.testing.idle();
    await fresh.store.sync.actions.start(RELAY);
    expect([await t.lines('connection'), await fresh.lines('connection')]).toEqual([
      ['Sync: paused', 'Sync: resumed', 'Sync: paused', 'Sync: resumed', 'Sync: stopped'],
      ['Sync: turned on'],
    ]);
  });

  it('[UI-113] sync after the start: up to date, by the page’s age; not after 30 s, by its timer; none where paused', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let age = 1_000;
    const t = await logged({ relay: RELAY, sinceLoad: () => age });
    age = 2_300;
    t.account.report({ state: 'synced', upToDateSince: Date.now() });
    t.account.report({ state: 'syncing' });
    t.account.report({ state: 'synced', upToDateSince: Date.now() });
    expect(await t.lines('connection')).toEqual(['Sync: up to date 2.3 s after the start']); // once

    age = 1_000;
    const slow = await logged({ relay: RELAY, sinceLoad: () => age });
    slow.account.report({ state: 'syncing' });
    age = 30_000;
    vi.advanceTimersByTime(29_000);
    expect(await slow.lines('connection')).toEqual(['Sync: not up to date 30 s after the start: still syncing']);

    age = 1_000;
    const frozen = await logged({ relay: RELAY, sinceLoad: () => age }); // its timer never ran: the page frozen past it
    frozen.account.report({ state: 'syncing' });
    age = 95_000;
    frozen.show();
    expect(await frozen.lines('connection')).toEqual(['Sync: not up to date 30\u00a0s after the start: still syncing']);

    const paused = await logged({ relay: RELAY, paused: true, sinceLoad: () => age });
    vi.advanceTimersByTime(30_000);
    expect(await paused.lines('connection')).toEqual([]);
  });

  it('[UI-113] the start’s times, drawn, or started hidden; the account’s size in a job after it', async () => {
    const t = await logged();
    expect(await t.lines('startTimes')).toEqual([
      'Start: ready 1.0 s after the page loaded (the storage 0.4 s, the first load 0.0 s); drawn at 1.0 s',
    ]);
    expect(await t.lines('account')).toEqual([expect.stringMatching(/^Account: \d+ tasks? \(0 done\), \d+ views?$/)]);
    const wake = await logged({ life: fakePage('hidden').life }); // iOS's launch for a background wake: loaded hidden
    expect(await wake.lines('startTimes')).toEqual([expect.stringMatching(/; started hidden$/)]);
    const switched = fakePage(); // loaded shown, switched away before the start ended
    switched.show('hidden');
    const away = await logged({ life: switched.life });
    expect(await away.lines('startTimes')).toEqual([expect.stringMatching(/; started hidden$/)]);
  });
});
