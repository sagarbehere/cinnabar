import { askToKeepOnOpen } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { browserKeeping } from '../keep-data';
import { createTestStore, DESKTOP_BROWSER, testAccount, testKeeping } from './testing';

// [UI-40] Keeping the data in a browser (ADR 148): the state Settings → Data shows, and when the app asks.

describe('keeping the data in a browser (ADR 148)', () => {
  it('[UI-40] a native app has none of it: no state, no command, and Start syncing asks nothing; a join’s note is taken', async () => {
    const localState = createMemoryLocalState();
    await askToKeepOnOpen(localState);
    const { store } = await createTestStore({ localState, keeping: null });
    await store.openSettings('data');
    expect(store.state.keep).toBeNull();
    await store.run('data.protect');
    expect(store.state.toast?.message).toBe('Couldn’t finish “Protect data in this browser”.'); // not offered, so it doesn't run
    expect(await localState.get('askToKeepData')).toBeNull();

    await store.run('sync.setUp');
    store.sync.actions.choose('sync');
    store.sync.actions.checkRelay('wss://sync.example.com');
    await store.sync.actions.start('wss://sync.example.com');
    await store.testing.idle();
    expect([store.state.sync.relay, store.state.keep, store.settings.keep.value]).toEqual([
      'wss://sync.example.com',
      null,
      null,
    ]); // synced, and nothing to ask
  });

  it('[UI-40] in a Safari tab on an iPhone, Settings → Data ends with Safari’s line, from the browser’s answer to the words (ADR 168)', async () => {
    const tab = await createTestStore({
      keeping: testKeeping({ host: { iosSafari: true, ios: true, installed: false } }).keeping,
    });
    const installed = await createTestStore({
      keeping: testKeeping({ host: { iosSafari: true, ios: true, installed: true } }).keeping,
    });
    expect(tab.store.settings.keep.value?.notes.at(-1)).toMatch(/^Safari deletes a site’s data after 7 days/);
    expect(installed.store.settings.keep.value?.notes.join(' ')).not.toMatch(/Safari deletes/);
  });

  it('[UI-40] Settings → Data reads the state when it opens; Protect data in this browser asks, and the answer shows', async () => {
    const { browser, keeping } = testKeeping({ grant: true });
    const { store } = await createTestStore({ keeping });
    expect([store.state.keep, browser.asks]).toEqual(['unprotected', 0]); // read at start, never asked on launch
    await store.run('data.protect');
    await store.testing.idle();
    expect([store.state.keep, browser.asks]).toEqual(['protected', 1]);
    await store.openSettings('data');
    expect(store.state.keep).toBe('protected');
  });

  it('[UI-40] the browser said no: by this launch’s ask, or by its permission; Ask again asks again', async () => {
    const refused = testKeeping({ grant: false });
    const { store } = await createTestStore({ keeping: refused.keeping });
    await store.run('data.protect');
    await store.testing.idle();
    await store.openSettings('data');
    expect(store.state.keep).toBe('refused');
    await store.run('data.protect');
    await store.testing.idle();
    expect(refused.browser.asks).toBe(2);

    const denied = await createTestStore({ keeping: testKeeping({ denied: true }).keeping });
    expect(denied.store.state.keep).toBe('refused');
  });

  it('[UI-40] Start syncing asks, and a question the browser holds (Firefox, waiting for the person) holds nothing else', async () => {
    const { browser, keeping } = testKeeping({ held: true });
    const { store } = await createTestStore({ account: testAccount(), keeping });
    await store.run('sync.setUp');
    store.sync.actions.choose('sync');
    store.sync.actions.checkRelay('wss://sync.example.com');
    await store.sync.actions.start('wss://sync.example.com');
    await store.testing.idle(); // the queue is free while the browser waits
    expect([browser.asks, store.state.keep, store.state.sync.relay]).toEqual([
      1,
      'unprotected',
      'wss://sync.example.com',
    ]);
    browser.answer(true);
    await new Promise((resolve) => setTimeout(resolve));
    await store.testing.idle();
    expect(store.state.keep).toBe('protected');
  });

  it('[UI-40] a joined account asks once it has opened, after the reload: the join’s note, taken once', async () => {
    const localState = createMemoryLocalState();
    await askToKeepOnOpen(localState);
    const first = testKeeping({ grant: true });
    await createTestStore({ localState, keeping: first.keeping });
    await new Promise((resolve) => setTimeout(resolve));
    expect(first.browser.asks).toBe(1);
    const second = testKeeping({ grant: true });
    await createTestStore({ localState, keeping: second.keeping });
    expect(second.browser.asks).toBe(0);
  });

  it('[UI-40] the app installed on an iPhone or iPad asks at launch until the data is kept; a tab, a desktop browser and kept data don’t (ADR 148’s amendment)', async () => {
    const launch = async (
      host: { iosSafari: boolean; ios: boolean; installed: boolean },
      o: { persisted?: boolean } = {},
    ) => {
      const browser = testKeeping({ grant: true, host, ...o });
      const { store } = await createTestStore({ keeping: browser.keeping });
      await new Promise((resolve) => setTimeout(resolve));
      await store.testing.idle();
      return [browser.browser.asks, store.state.keep];
    };
    expect(await launch({ iosSafari: true, ios: true, installed: true })).toEqual([1, 'protected']); // the iPhone's Home Screen app
    expect(await launch({ iosSafari: false, ios: true, installed: true })).toEqual([1, 'protected']); // installed from another browser on iOS
    expect(await launch({ iosSafari: true, ios: true, installed: true }, { persisted: true })).toEqual([
      0,
      'protected',
    ]); // kept already
    expect(await launch({ iosSafari: true, ios: true, installed: false })).toEqual([0, 'unprotected']); // a Safari tab
    expect(await launch({ iosSafari: false, ios: false, installed: true })).toEqual([0, 'unprotected']); // a desktop's installed web app
    // refused: shown so, and asked again at the next launch
    const refusing = testKeeping({ grant: false, host: { iosSafari: true, ios: true, installed: true } });
    for (const launches of [1, 2]) {
      const { store } = await createTestStore({ keeping: refusing.keeping });
      await new Promise((resolve) => setTimeout(resolve));
      await store.testing.idle();
      expect([refusing.browser.asks, store.state.keep]).toEqual([launches, 'refused']);
    }
  });
});

describe('the browser’s answers', () => {
  it('[UI-40] a browser that doesn’t know the permission (Safari refuses the query) is not taken to have said no', async () => {
    const storage = { persisted: async () => false, persist: async () => false };
    const unknown = browserKeeping(
      storage,
      { query: () => Promise.reject(new TypeError('persistent-storage is not a permission name')) },
      DESKTOP_BROWSER,
    );
    expect(await unknown.read()).toBe('unprotected');
    expect(await unknown.ask()).toBe('refused');
    expect(await unknown.read()).toBe('refused'); // this launch's ask said no
    expect(await browserKeeping(storage, undefined, DESKTOP_BROWSER).read()).toBe('unprotected');
    expect(await browserKeeping({ ...storage, persisted: async () => true }, undefined, DESKTOP_BROWSER).read()).toBe(
      'protected',
    );
    // Only that refusal means "doesn't know it": any other failure is reported, never read as an answer.
    const failing = browserKeeping(
      storage,
      { query: () => Promise.reject(new Error('the browser broke')) },
      DESKTOP_BROWSER,
    );
    await expect(failing.read()).rejects.toThrow('the browser broke');
  });
});
