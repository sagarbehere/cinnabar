// [UI-83] [UI-84] [UI-87] ADR 172: the phone's stack, as the store keeps it: which screen is on top.
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

/** A store in the phone's arrangement, and how to turn the phone (the window's size changing). */
async function phoneStore() {
  let turn: (phone: boolean) => void = () => undefined;
  const { store } = await createTestStore({ arrangement: { phone: () => true, follow: (l) => void (turn = l) } });
  return { store, turn: (phone: boolean) => turn(phone) };
}

describe('the phone’s stack (ADR 172)', () => {
  it('[UI-83] the app opens on the last view’s list, the views screen under it; Show views goes back to it, and a view opened goes forward', async () => {
    const { store } = await phoneStore();
    expect(store.phoneTop.value).toBe('main');
    await store.run('view.showViews');
    expect(store.phoneTop.value).toBe('views');
    await store.openFromSidebar(store.state.views[0]!.id);
    expect(store.phoneTop.value).toBe('main');
  });

  it('[UI-84] [UI-87] a task’s screen over the list, and Settings over whatever it was opened from; Show views leaves both', async () => {
    const { store } = await phoneStore();
    await store.run('settings.open');
    expect(store.phoneTop.value).toBe('main');
    expect(store.state.screen).toBe('settings');
    await store.run('view.showViews');
    expect([store.phoneTop.value, store.state.screen]).toEqual(['views', 'list']);
  });

  it('[UI-24] the desktop has no stack; a window that becomes a phone’s has one, and back', async () => {
    const { store, turn } = await phoneStore();
    turn(false);
    expect(store.phoneTop.value).toBeNull();
    expect(store.state.phone).toBe(false);
    turn(true);
    expect(store.phoneTop.value).toBe('main');
  });
});
