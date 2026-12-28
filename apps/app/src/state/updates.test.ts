import { describe, expect, it } from 'vitest';
import type { NewVersion } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { createTestStore } from './testing';

// [UI-81] A new version that waits (ADR 147 decision 6): the banner's state, Reload and ×.

function testUpdates() {
  const listeners: ((next: NewVersion | null) => void)[] = [];
  const calls: string[] = [];
  return {
    calls,
    /** The worker reports a new version that installed and waits; the Mac's check, a newer release. */
    arrive: (next: NewVersion = { kind: 'reload' }) => listeners.forEach((listener) => listener(next)),
    updates: {
      onWaiting: (listener: (next: NewVersion | null) => void) => void listeners.push(listener),
      apply: async () => void calls.push('apply'),
    },
  };
}

/** The Mac's check, whose switch the store reads once the account is open (ADR 254 decision 5). */
function macUpdates() {
  const u = testUpdates();
  const switched: boolean[] = [];
  const listeners: ((next: NewVersion | null) => void)[] = [];
  return {
    ...u,
    switched,
    tellGone: () => listeners.forEach((listener) => listener(null)),
    updates: {
      ...u.updates,
      onWaiting: (listener: (next: NewVersion | null) => void) => {
        u.updates.onWaiting(listener);
        listeners.push(listener);
      },
      switchTo: (on: boolean) => void switched.push(on),
    },
  };
}

const RELOAD = { banner: 'waiting', next: { kind: 'reload' } };

describe('a new version that waits', () => {
  it('[UI-81] nothing shows until one waits; then the banner, and Reload to update hands over', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    expect(store.state.update).toBeNull();
    u.arrive();
    await store.testing.idle();
    expect(store.state.update).toEqual(RELOAD);
    await store.run('app.update');
    expect(u.calls).toEqual(['apply']);
  });

  it('[UI-81] × hides it until the next launch: another report doesn’t bring it back, and Reload to update still works', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    u.arrive();
    await store.testing.idle();
    await store.run('app.hideUpdate');
    expect(store.state.update).toEqual({ ...RELOAD, banner: 'hidden' });
    u.arrive();
    await store.testing.idle();
    expect(store.state.update).toEqual({ ...RELOAD, banner: 'hidden' });
    await store.run('app.update');
    expect(u.calls).toEqual(['apply']);
  });

  it('[UI-81] [UI-67] R-328: Reload to update over the view editor with unsaved changes asks first; it reloads only after Discard', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    u.arrive();
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    await store.run('app.update');
    expect([u.calls, typeof store.state.editor?.leaving]).toEqual([[], 'function']);
    store.editorLeave.stay();
    expect(u.calls).toEqual([]);
    await store.run('app.update');
    await store.editorLeave.discard();
    expect(u.calls).toEqual(['apply']);
  });

  it('[UI-81] a native app has none: neither command runs', async () => {
    const { store } = await createTestStore({ updates: null });
    await store.run('app.update');
    expect(store.state.toast?.message).toBe('Couldn’t finish “Reload to update”.');
    expect(store.state.update).toBeNull();
  });

  it('[UI-81] the Mac’s newer release: the banner, Download opens its page without leaving the view editor; a newer one later keeps × as it was', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    u.arrive({ kind: 'download', version: '0.9.1' });
    await store.testing.idle();
    expect(store.state.update).toEqual({ banner: 'waiting', next: { kind: 'download', version: '0.9.1' } });
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    await store.run('app.downloadUpdate');
    expect([u.calls, store.state.editor?.leaving]).toEqual([['apply'], undefined]);
    await store.run('app.hideUpdate');
    u.arrive({ kind: 'download', version: '0.9.2' });
    await store.testing.idle();
    expect(store.state.update).toEqual({ banner: 'hidden', next: { kind: 'download', version: '0.9.2' } });
  });

  it('[UI-81] ADR 254 decision 5: the Mac’s check is switched on once the account is open, its switch kept on this device', async () => {
    const u = macUpdates();
    const localState = createMemoryLocalState();
    const { store } = await createTestStore({ updates: u.updates, localState });
    await store.testing.idle();
    expect([u.switched, store.state.macUpdates]).toEqual([[true], true]);
    await store.run('settings.macUpdatesOff');
    await store.testing.idle(); // the command's own write is heard too: the check isn't told twice
    expect([u.switched, store.state.macUpdates]).toEqual([[true, false], false]);
    // off, then a restart: never switched on, so the check asks nothing, not even at launch
    const again = macUpdates();
    const restarted = await createTestStore({ updates: again.updates, localState });
    await restarted.store.testing.idle();
    expect([again.switched, restarted.store.state.macUpdates]).toEqual([[false], false]);
    await restarted.store.run('settings.macUpdatesOn');
    expect(again.switched).toEqual([false, true]);
  });

  it('[UI-81] ADR 254 decision 5: another value of this device changing tells the check nothing (it would ask again)', async () => {
    const u = macUpdates();
    const localState = createMemoryLocalState();
    const { store } = await createTestStore({ updates: u.updates, localState });
    await store.testing.idle();
    await localState.set('lastView', 'a view'); // as opening a view writes, in this window or another
    await localState.set('theme', 'dark');
    await store.testing.idle();
    expect(u.switched).toEqual([true]);
  });

  it('[UI-81] ADR 254 decision 5: a version the check tells of as gone takes the banner away', async () => {
    const u = macUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    u.arrive({ kind: 'download', version: '99.0.0' });
    await store.testing.idle();
    expect(store.state.update?.next).toEqual({ kind: 'download', version: '99.0.0' });
    u.tellGone();
    await store.testing.idle();
    expect(store.state.update).toBeNull();
  });

  it('[UI-81] where the app checks for none of its own (the web app’s worker), no switch is read or offered', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    await store.testing.idle();
    expect(store.state.macUpdates).toBeNull(); // so Settings shows no row to run its commands
  });
});
