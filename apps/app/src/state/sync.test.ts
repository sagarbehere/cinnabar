import { describe, expect, it } from 'vitest';
import { CoreError, readRelay } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { createTestStore, testAccount } from './testing';

// [UI-23] The sync dialog (ADR 139): its pages, starting, joining, and the empty list's hint.

async function dialogStore(o: Parameters<typeof testAccount>[0] = {}) {
  const account = testAccount(o);
  const localState = createMemoryLocalState();
  const t = await createTestStore({ account, localState });
  return { ...t, account, localState, page: () => t.store.state.sync.dialog?.page ?? 'closed', error: () => t.store.state.sync.dialog?.error };
}

describe('the sync dialog (ADR 139)', () => {
  it('[UI-23] opens over Settings → Sync on its two ways; each goes page by page, and back closes it from the first', async () => {
    const { store, page } = await dialogStore();
    await store.run('sync.setUp');
    expect([store.state.screen, store.state.settings.section, page()]).toEqual(['settings', 'sync', 'choose']);
    const a = store.sync.actions;
    a.choose('sync');
    a.checkRelay('wss://sync.example.com');
    await store.idle();
    expect(page()).toBe('phrase');
    for (const expected of ['relay', 'choose', 'closed']) {
      a.back();
      await store.idle();
      expect(page()).toBe(expected);
    }
    await store.run('sync.setUp');
    a.choose('join');
    await store.idle();
    expect(page()).toBe('join');
  });

  it('[UI-23] [SYNC-19] Continue refuses a relay that isn’t one, with the reason; Start syncing keeps it, syncs, and the dialog goes', async () => {
    const { store, account, localState, page, error } = await dialogStore();
    await store.run('sync.setUp');
    store.sync.actions.choose('sync');
    store.sync.actions.checkRelay('sync.example.com');
    await store.idle();
    expect([page(), error()]).toEqual(['relay', 'A relay is an address such as wss://sync.example.com.']);

    await store.sync.actions.start(' wss://sync.example.com ');
    expect([page(), store.state.sync.relay, await readRelay(localState), account.calls]).toEqual(['closed', 'wss://sync.example.com', 'wss://sync.example.com', ['sync wss://sync.example.com']]);
    await store.run('sync.setUp'); // a device that syncs doesn't set it up again
    expect([page(), store.state.toast?.message]).toEqual(['closed', 'Couldn’t finish “Set up sync…”.']);
  });

  it('[UI-23] Copy puts the phrase on the clipboard and says so', async () => {
    const { store, account } = await dialogStore();
    store.sync.actions.copyPhrase();
    await store.idle();
    expect([account.calls, store.state.toast?.message]).toEqual([['copy test words'], 'Recovery phrase copied.']);
  });

  it('[UI-23] joining runs with what was typed; a refusal shows its reason in the dialog, which stays', async () => {
    const { store, account, page } = await dialogStore();
    await store.run('sync.setUp');
    store.sync.actions.choose('join');
    await store.sync.actions.join('some words', 'wss://sync.example.com');
    expect(account.calls).toEqual(['join some words wss://sync.example.com']);

    const refusing = await dialogStore({ join: async () => { throw new CoreError('This device already uses that account.'); } });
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
    await store.idle(); // the change's refresh
    expect(store.state.sync.holdsTasks).toBe(true);
    await store.run('sync.setUp');
    expect(store.state.sync.dialog?.tasks).toBe(1);
  });
});
