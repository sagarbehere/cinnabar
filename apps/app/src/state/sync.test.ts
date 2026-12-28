import { afterEach, describe, expect, it, vi } from 'vitest';
import { CoreError, readSync, TEXT_SIZES, zonedClock } from '@cinnabar/core';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { startTextSize, startTheme } from '@cinnabar/ui/logic';
import { createTestStore, testAccount } from './testing';

// [UI-23] The sync dialog (ADR 139): its pages, starting, joining, and the empty list's hint.

async function dialogStore(o: Parameters<typeof testAccount>[0] = {}) {
  const account = testAccount(o);
  const localState = createMemoryLocalState(o.relay ? { sync: { relay: o.relay, paused: o.paused ?? false } } : {}); // as the account was opened from
  const t = await createTestStore({ account, localState });
  return {
    ...t,
    account,
    localState,
    page: () => t.store.state.sync.dialog?.page ?? 'closed',
    error: () => t.store.state.sync.dialog?.error,
  };
}

describe('the sync dialog (ADR 139)', () => {
  it('[UI-23] opens over Settings → Sync on its two ways; each goes page by page, and back closes it from the first', async () => {
    const { store, page } = await dialogStore();
    await store.run('sync.setUp');
    expect([store.state.screen, store.state.settings.section, page()]).toEqual(['settings', 'sync', 'choose']);
    const a = store.sync.actions;
    a.choose('sync');
    a.checkRelay('wss://sync.example.com');
    await store.testing.idle();
    expect(page()).toBe('phrase');
    for (const expected of ['relay', 'choose', 'closed']) {
      a.back();
      await store.testing.idle();
      expect(page()).toBe(expected);
    }
    await store.run('sync.setUp');
    a.choose('join');
    await store.testing.idle();
    expect(page()).toBe('join');
  });

  it('[UI-23] [SYNC-19] Continue refuses a relay that isn’t one, with the reason; Start syncing keeps it, syncs, and the dialog goes', async () => {
    const { store, account, localState, page, error } = await dialogStore();
    await store.run('sync.setUp');
    store.sync.actions.choose('sync');
    store.sync.actions.checkRelay('sync.example.com');
    await store.testing.idle();
    expect([page(), error()]).toEqual(['relay', 'A relay is an address such as wss://sync.example.com.']);
    store.sync.actions.checkRelay(' wss://sync.example.com ');
    await store.testing.idle();
    expect(page()).toBe('phrase');

    await store.sync.actions.start(' wss://sync.example.com ');
    expect([page(), store.state.sync.relay, await readSync(localState), account.calls]).toEqual([
      'closed',
      'wss://sync.example.com',
      { relay: 'wss://sync.example.com', paused: false },
      ['sync wss://sync.example.com'],
    ]);
    await store.run('sync.setUp'); // a device that syncs doesn't set it up again
    expect([page(), store.state.toast?.message]).toEqual(['closed', 'Couldn’t finish “Set up sync…”.']);
  });

  it('[UI-23] Copy puts the phrase on the clipboard and says so', async () => {
    const { store, account } = await dialogStore();
    store.sync.actions.copyPhrase();
    await store.testing.idle();
    expect([account.calls, store.state.toast?.message]).toEqual([['copy test words'], 'Recovery phrase copied.']);
  });

  it('[UI-23] joining runs with what was typed; a refusal shows its reason in the dialog, which stays', async () => {
    const { store, account, page } = await dialogStore();
    await store.run('sync.setUp');
    store.sync.actions.choose('join');
    await store.sync.actions.join('some words', 'wss://sync.example.com');
    expect(account.calls).toEqual(['join some words wss://sync.example.com']);

    const refusing = await dialogStore({
      join: async () => {
        throw new CoreError('This device already uses that account.');
      },
    });
    await refusing.store.run('sync.setUp');
    refusing.store.sync.actions.choose('join');
    await refusing.store.sync.actions.join('test words', 'wss://sync.example.com');
    expect([refusing.page(), refusing.error()]).toEqual(['join', 'This device already uses that account.']);
    expect(page()).toBe('join');
  });

  it('[UI-23] the join page counts the tasks it would replace; the hint shows while the account holds none', async () => {
    const { store, core } = await dialogStore();
    expect(store.state.sync.holdsTasks).toBe(false);
    await core.task({ title: 'Buy milk' });
    await store.testing.idle(); // the change's refresh
    expect(store.state.sync.holdsTasks).toBe(true);
    await store.run('sync.setUp');
    expect(store.state.sync.dialog?.tasks).toBe(1);
  });
});

describe('the sync status (ADR 143)', () => {
  afterEach(() => vi.useRealTimers());

  it('[UI-76] follows what storage reports; a lost connection shows only once its 5 seconds have passed; a time follows the day (ADR 194)', async () => {
    vi.useFakeTimers({ now: Date.parse(`${FIXTURE_TODAY}T09:20:00.000Z`) });
    let now = `${FIXTURE_TODAY}T09:20:00.000Z`; // a Sunday, in the clock's zone (UTC)
    let newDay = (): void => undefined;
    const account = testAccount({ relay: 'wss://sync.example.com' });
    const localState = createMemoryLocalState({ sync: { relay: 'wss://sync.example.com', paused: false } });
    const { store } = await createTestStore({
      account,
      localState,
      clock: zonedClock('UTC', () => now),
      watchMinute: (f) => (newDay = f),
    });
    const shown = () => store.sync.shown.value;
    expect(shown()).toMatchObject({ tone: 'syncing', short: null }); // a relay, and nothing reported yet
    account.report({ state: 'synced', upToDateSince: Date.parse(`${FIXTURE_TODAY}T09:14:00.000Z`) });
    expect(shown()).toMatchObject({ words: 'Synced.', upToDate: 'Up to date since 09:14.' });
    now = '2026-09-28T09:20:00.000Z';
    newDay();
    await store.testing.idle();
    expect(shown().upToDate).toBe('Up to date since Sun 09:14.');

    account.report({ state: 'lost', since: Date.now() });
    expect(shown()).toMatchObject({ tone: 'syncing', short: null, upToDate: null });
    vi.advanceTimersByTime(5_000);
    expect(shown()).toMatchObject({
      tone: 'attention',
      short: 'Can’t reach relay',
      words: 'Can’t reach the relay since Sun 09:20, or it refused this account.',
    });
  });

  it('[UI-76] local only while this device has no relay, whatever storage says', async () => {
    const { store, account } = await dialogStore();
    for (const status of [
      { state: 'none' },
      { state: 'synced', upToDateSince: 0 },
      { state: 'lost', since: 0 },
    ] as const) {
      account.report(status);
      expect(store.sync.shown.value).toMatchObject({ tone: 'off', short: null });
    }
  });

  it('[UI-77] Copy puts the owner id on the clipboard and says so', async () => {
    const { store, account } = await dialogStore({ relay: 'wss://sync.example.com' });
    store.sync.actions.copyOwnerId(); // the button's click, or ⌘C: the copy starts in that handler
    await store.testing.idle();
    expect([account.calls, store.state.toast?.message]).toEqual([['copy test-owner-id'], 'Owner id copied.']);
  });
});

describe('pausing and removing sync (ADR 145)', () => {
  it('[UI-78] the switch pauses: the pause is kept, the connection closed, the status paused; on resumes through the relay', async () => {
    const { store, account, localState } = await dialogStore({ relay: 'wss://sync.example.com' });
    await store.runControl('sync.pause', {});
    expect([store.state.sync.paused, await readSync(localState), account.calls, store.sync.shown.value.tone]).toEqual([
      true,
      { relay: 'wss://sync.example.com', paused: true },
      ['disconnect'],
      'paused',
    ]);
    await store.runControl('sync.resume', {});
    expect([store.state.sync.paused, await readSync(localState), account.calls]).toEqual([
      false,
      { relay: 'wss://sync.example.com', paused: false },
      ['disconnect', 'sync wss://sync.example.com'],
    ]);
  });

  it('[UI-78] a device that opens paused stays paused, and resumes from the palette', async () => {
    const { store, account } = await dialogStore({ relay: 'wss://sync.example.com', paused: true });
    expect(store.sync.shown.value.short).toBe('Sync paused');
    await store.run('sync.resume');
    expect(account.calls).toEqual(['sync wss://sync.example.com']);
  });

  it('[UI-79] Remove sync asks first; Keep syncing changes nothing; Remove sync forgets the relay and the pause, and Set up sync… is back', async () => {
    const { store, account, localState } = await dialogStore({ relay: 'wss://sync.example.com', paused: true });
    await store.run('sync.remove');
    expect(store.state.sync.removeAsk).toBe(true);
    store.sync.actions.keepSyncing();
    await store.testing.idle();
    expect([store.state.sync.removeAsk, store.state.sync.relay, account.calls]).toEqual([
      false,
      'wss://sync.example.com',
      [],
    ]);

    await store.run('sync.remove');
    await store.sync.actions.removeSync();
    expect([
      store.state.sync.removeAsk,
      store.state.sync.relay,
      store.state.sync.paused,
      await localState.get('sync'),
    ]).toEqual([false, null, false, null]);
    expect([account.calls, store.state.toast?.message, store.sync.shown.value.tone]).toEqual([
      [],
      'Removed sync from this device. Its data stays here.',
      'off',
    ]); // paused: no connection to close
    await store.run('sync.setUp');
    expect(store.state.sync.dialog?.page).toBe('choose');
  });
});

describe('the shell’s mark (ADR 211)', () => {
  it('[UI-111] is told this device’s relay once after the start, then whenever it is set, paused (kept) or removed (told again as each window follows: the phrase store writes only a difference)', async () => {
    const { store, account } = await dialogStore();
    await store.testing.idle();
    expect(account.marks).toEqual([null]); // local-only: an install from before the relay was in the mark gets one
    await store.run('sync.setUp');
    store.sync.actions.choose('sync');
    store.sync.actions.checkRelay('wss://sync.example.com');
    await store.sync.actions.start('wss://sync.example.com');
    await store.runControl('sync.pause', {});
    await store.testing.idle();
    expect(account.marks.at(-1)).toBe('wss://sync.example.com'); // a pause keeps the relay
    await store.run('sync.remove');
    await store.sync.actions.removeSync();
    await store.testing.idle();
    const changes = account.marks.filter((relay, i) => i === 0 || relay !== account.marks[i - 1]);
    expect([changes, account.marks.at(-1)]).toEqual([[null, 'wss://sync.example.com', null], null]);
  });
});

describe('two windows on one device (ADR 167)', () => {
  const RELAY = 'wss://sync.example.com';
  /** Two stores on one device's local state, each with its own connection, as two browser windows are. */
  async function twoWindows() {
    const localState = createMemoryLocalState({ sync: { relay: RELAY, paused: false } });
    const [a, b] = [testAccount({ relay: RELAY }), testAccount({ relay: RELAY })];
    const host = { setTheme: () => undefined, systemDark: () => false, onSystemChange: () => () => undefined };
    const one = await createTestStore({ account: a, localState, theme: await startTheme(host, localState) });
    const other = await createTestStore({ account: b, localState, theme: await startTheme(host, localState) });
    return { one: one.store, other: other.store, otherCalls: b.calls };
  }

  it('[UI-78] [DATA-13] a pause, a resume or a removal in one window: the other’s connection and Settings → Sync follow', async () => {
    const { one, other, otherCalls } = await twoWindows();
    await one.runControl('sync.pause', {});
    await other.testing.idle();
    expect([other.state.sync.paused, otherCalls, other.sync.shown.value.tone]).toEqual([
      true,
      ['disconnect'],
      'paused',
    ]);
    await one.runControl('sync.resume', {});
    await other.testing.idle();
    expect([other.state.sync.paused, otherCalls]).toEqual([false, ['disconnect', `sync ${RELAY}`]]);
    await one.run('sync.remove');
    await one.sync.actions.removeSync();
    await other.testing.idle();
    expect([other.state.sync.relay, otherCalls, other.sync.shown.value.tone]).toEqual([
      null,
      ['disconnect', `sync ${RELAY}`, 'disconnect'],
      'off',
    ]);
  });

  it('[UI-78] [UI-79] a pause in one window that reads after the other removed sync writes nothing, and the window shows sync removed (R-229)', async () => {
    const localState = createMemoryLocalState({ sync: { relay: RELAY, paused: false } });
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (open = resolve));
    let held = false;
    // The second window's reads wait at the gate once its pause has started: its job reads after the first window's removal
    const gated = {
      ...localState,
      get: async (key: string) => (held ? (await gate, localState.get(key)) : localState.get(key)),
    };
    const host = { setTheme: () => undefined, systemDark: () => false, onSystemChange: () => () => undefined };
    const [a, b] = [testAccount({ relay: RELAY }), testAccount({ relay: RELAY })];
    const one = (await createTestStore({ account: a, localState, theme: await startTheme(host, localState) })).store;
    const other = (await createTestStore({ account: b, localState: gated, theme: await startTheme(host, localState) }))
      .store;
    held = true;
    const pausing = other.runControl('sync.pause', {});
    await one.run('sync.remove');
    await one.sync.actions.removeSync();
    open();
    await pausing;
    expect([other.state.sync.relay, other.state.sync.paused]).toEqual([null, false]); // the pause's own job follows what is kept (before the follow job runs)
    await other.testing.idle();
    expect(await readSync(localState)).toBeNull();
    expect([other.state.sync.relay, other.state.sync.paused, b.calls.at(-1)]).toEqual([null, false, 'disconnect']);
  });

  it('[DATA-13] [CMD-48] the device’s name given in one window signs the other’s writes from then on', async () => {
    const { one, other } = await twoWindows();
    await one.run('settings.renameDevice', { label: 'Desk' });
    await other.testing.idle();
    expect([other.state.settings.device, other.testing.core.device]).toEqual(['Desk', 'Desk']);
  });

  it('[UI-94] [CMD-54] [DATA-13] a text size chosen in one window: the other draws at it', async () => {
    const localState = createMemoryLocalState();
    const drawn: number[][] = [[], []];
    const [one, other] = await Promise.all(
      drawn.map(
        async (sizes) =>
          (
            await createTestStore({
              localState,
              textSize: await startTextSize({ setTextSize: (px) => void sizes.push(px) }, localState),
            })
          ).store,
      ),
    );
    await one!.run('settings.largerText');
    await other!.testing.idle();
    expect(drawn.map((sizes) => sizes.at(-1))).toEqual([TEXT_SIZES.default + 1, TEXT_SIZES.default + 1]);
  });

  it('[UI-02] [DATA-13] a theme chosen in one window: the other shows it', async () => {
    const { one, other } = await twoWindows();
    await one.run('settings.setTheme', { theme: 'dark' });
    await other.testing.idle();
    expect(other.themePreference.value).toBe('dark');
  });
});

describe('adding a device (ADR 146)', () => {
  it('[UI-80] opens on the warning; Show the code, W swaps to the words and back, Done closes; the code holds the phrase and relay', async () => {
    const { store } = await dialogStore({ relay: 'wss://sync.example.com' });
    const page = () => store.state.sync.addDevice;
    await store.run('sync.addDevice');
    expect(page()).toBe('warning');
    const a = store.sync.actions;
    for (const [act, expected] of [
      [a.showCode, 'code'],
      [a.toggleWords, 'words'],
      [a.toggleWords, 'code'],
      [a.closeAddDevice, null],
    ] as const) {
      act();
      await store.testing.idle();
      expect(page()).toBe(expected);
    }
    expect(store.sync.deviceCode.value).toBe('cinnabar-join:1?relay=wss%3A%2F%2Fsync.example.com&phrase=test+words');
  });

  it('[UI-80] Copy copies the code’s text, which Join takes pasted, and says so (ADR 149)', async () => {
    const { store, account } = await dialogStore({ relay: 'wss://sync.example.com' });
    await store.run('sync.addDevice');
    store.sync.actions.showCode();
    store.sync.actions.copyJoinText();
    await store.testing.idle();
    expect(account.calls).toContain('copy cinnabar-join:1?relay=wss%3A%2F%2Fsync.example.com&phrase=test+words');
    expect(store.state.toast?.message).toBe('Copied: paste it into Join on the other device.');
  });

  it('[UI-80] no code while this device doesn’t sync', async () => {
    const { store } = await dialogStore();
    expect(store.sync.deviceCode.value).toBeNull();
  });

  it('[UI-80] [UI-79] an answer queued after Esc does nothing: no code shown, no sync removed, once its dialog has closed', async () => {
    const { store, account } = await dialogStore({ relay: 'wss://sync.example.com' });
    const a = store.sync.actions;
    await store.run('sync.addDevice');
    a.closeAddDevice(); // Esc, then Enter, both still waiting in the queue
    a.showCode();
    await store.testing.idle();
    expect(store.state.sync.addDevice).toBeNull();

    await store.run('sync.remove');
    a.keepSyncing(); // Esc, then R
    await a.removeSync(); // queued after it, so it runs once Keep syncing has
    expect([store.state.sync.relay, account.calls]).toEqual(['wss://sync.example.com', []]);
  });

  it('[UI-23] Start syncing or Join queued after Esc does nothing once the dialog has gone back or closed', async () => {
    const { store, account, localState } = await dialogStore();
    const a = store.sync.actions;
    await store.run('sync.setUp');
    a.choose('sync');
    a.checkRelay('wss://sync.example.com');
    await store.testing.idle();
    a.back(); // Esc on the phrase page, then Enter, both still waiting
    await a.start('wss://sync.example.com'); // queued after Back, so it runs on the page Back left
    expect([store.state.sync.dialog?.page, store.state.sync.relay, await readSync(localState)]).toEqual([
      'relay',
      null,
      null,
    ]);

    a.back();
    a.choose('join');
    await store.testing.idle();
    a.back(); // Esc on the join page, then Enter
    await a.join('some words', 'wss://sync.example.com');
    expect([store.state.sync.dialog?.page, account.calls]).toEqual(['choose', []]);
  });
});
