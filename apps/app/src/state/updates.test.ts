import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

// [UI-81] A new version that waits (ADR 147 decision 6): the banner's state, Reload and ×.

function testUpdates() {
  const listeners: (() => void)[] = [];
  const calls: string[] = [];
  return {
    calls,
    /** The worker reports a new version that installed and waits. */
    arrive: () => listeners.forEach((listener) => listener()),
    updates: {
      onWaiting: (listener: () => void) => void listeners.push(listener),
      apply: async () => void calls.push('apply'),
    },
  };
}

describe('a new version that waits', () => {
  it('[UI-81] nothing shows until one waits; then the banner, and Reload to update hands over', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    expect(store.state.update).toBeNull();
    u.arrive();
    await store.idle();
    expect(store.state.update).toBe('waiting');
    await store.run('app.update');
    expect(u.calls).toEqual(['apply']);
  });

  it('[UI-81] × hides it until the next launch: another report doesn’t bring it back, and Reload to update still works', async () => {
    const u = testUpdates();
    const { store } = await createTestStore({ updates: u.updates });
    u.arrive();
    await store.idle();
    await store.run('app.hideUpdate');
    expect(store.state.update).toBe('hidden');
    u.arrive();
    await store.idle();
    expect(store.state.update).toBe('hidden');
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
});
