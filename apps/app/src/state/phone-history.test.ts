// [UI-87] ADR 172 decision 3, D67: Back, and the history entries that let iOS's edge swipe and the browser's back reach it.
import { describe, expect, it } from 'vitest';
import { createTestStore, memoryHistory } from './testing';

/** A store in the phone's arrangement (or the desktop's), on a browser history in memory. */
async function backStore(o: { phone?: boolean; depth?: number } = {}) {
  const history = memoryHistory();
  for (let d = 1; d <= (o.depth ?? 0); d++) history.host.push(d); // entries a reload kept
  const { store } = await createTestStore({ arrangement: { phone: () => o.phone ?? true, follow: () => undefined }, history: history.host });
  /** Lets the browser answer, the queue run what it posted, and the entries follow, as many turns as that takes. */
  const settle = async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
      await store.idle();
    }
  };
  await settle();
  return { store, history, settle };
}

describe('Back on the phone (ADR 172 decision 3)', () => {
  it('[UI-87] each thing open has an entry: a swipe closes a task’s screen, then the list for the views screen; at the bottom a Safari tab’s back leaves the page', async () => {
    const { store, history, settle } = await backStore();
    expect(history.depth()).toBe(1); // the list over the views screen
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['detail', 2]);
    history.back(); // iOS's edge swipe
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    history.back();
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
    history.back();
    await settle();
    expect([store.phoneTop.value, history.left()]).toEqual(['views', true]);
  });

  it('[UI-87] something closed another way takes its entry with it: Esc, a control, Show views', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    await store.runKey('Escape');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    await store.run('settings.open');
    await settle();
    expect(history.depth()).toBe(2);
    await store.run('view.showViews');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
    history.forward(); // the browser's forward reopens nothing: what is open decides
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['views', 0]);
  });

  it('[UI-84] [UI-87] “‹” is Back through the history: the same path as the swipe', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    await settle();
    await store.run('app.back');
    await settle();
    expect([store.phoneTop.value, history.depth()]).toEqual(['main', 1]);
    expect(history.length()).toBe(3); // it went back over the task's entry, not around it
  });

  it('[UI-87] [UI-84] the “⋯” menu closes first, then the task’s screen', async () => {
    const { store, history, settle } = await backStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    store.menuShown('task', true);
    await settle();
    expect(history.depth()).toBe(3);
    history.back();
    await settle();
    expect([store.state.menu, store.phoneTop.value]).toEqual([null, 'detail']);
    expect(store.taskScreenMenu.value.map((i) => i.id)).toEqual(['task.newSubtask', 'task.moveTo', 'task.delete']); // [UI-84]
  });

  it('[UI-67] [UI-87] Back over the view editor with changes asks first; Back again keeps editing; with none, it closes to where it was opened', async () => {
    const { store, history, settle } = await backStore();
    await store.run('settings.open');
    await store.testing.openViewEditor(store.state.views[0]!.id, { returnTo: 'settings' });
    await settle();
    store.editorSession.value!.setName('Capture');
    history.back();
    await settle();
    expect([store.state.screen, store.state.editor?.leaving ? 'asking' : null]).toEqual(['editor', 'asking']);
    history.back(); // Esc's order: the question first, which keeps editing
    await settle();
    expect([store.state.screen, store.state.editor?.leaving ?? null]).toEqual(['editor', null]);
    store.editorSession.value!.setName(store.state.views[0]!.name); // its changes undone
    history.back();
    await settle();
    expect([store.state.screen, store.state.settings.section]).toEqual(['settings', 'views']); // [UI-58] back where Edit view… was chosen
    history.back();
    await settle();
    expect([store.state.screen, store.phoneTop.value]).toEqual(['list', 'main']);
  });

  it('[UI-87] a reload’s entries left over are gone back over; the desktop keeps none', async () => {
    const reloaded = await backStore({ depth: 3 });
    expect(reloaded.history.depth()).toBe(1);
    const desktop = await backStore({ phone: false });
    await desktop.store.run('settings.open');
    await desktop.settle();
    expect(desktop.history.depth()).toBe(0);
  });
});
