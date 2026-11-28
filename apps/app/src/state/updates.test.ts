import { describe, expect, it } from 'vitest';
import type { NewVersion } from '@cinnabar/core';
import { createTestStore } from './testing';

// [UI-81] A new version that waits (ADR 147 decision 6): the banner's state, Reload and ×.

function testUpdates() {
  const listeners: ((next: NewVersion) => void)[] = [];
  const calls: string[] = [];
  return {
    calls,
    /** The worker reports a new version that installed and waits; the Mac's check, a newer release. */
    arrive: (next: NewVersion = { kind: 'reload' }) => listeners.forEach((listener) => listener(next)),
    updates: {
      onWaiting: (listener: (next: NewVersion) => void) => void listeners.push(listener),
      apply: async () => void calls.push('apply'),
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
    await store.idle();
    expect(store.state.update).toEqual(RELOAD);
    await store.run('app.update');
    expect(u.calls).toEqual(['apply']);
  });

  it('[UI-81] × hides it until the next launch: another report doesn’t bring it back, and Reload to update still works', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    u.arrive();
    await store.idle();
    await store.run('app.hideUpdate');
    expect(store.state.update).toEqual({ ...RELOAD, banner: 'hidden' });
    u.arrive();
    await store.idle();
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
    await store.idle();
    expect(store.state.update).toEqual({ banner: 'waiting', next: { kind: 'download', version: '0.9.1' } });
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    await store.run('app.downloadUpdate');
    expect([u.calls, store.state.editor?.leaving]).toEqual([['apply'], undefined]);
    await store.run('app.hideUpdate');
    u.arrive({ kind: 'download', version: '0.9.2' });
    await store.idle();
    expect(store.state.update).toEqual({ banner: 'hidden', next: { kind: 'download', version: '0.9.2' } });
  });
});
