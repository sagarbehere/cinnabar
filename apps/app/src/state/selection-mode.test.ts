// [UI-85] ADR 173 decision 4, D80: the phone's selection mode, in the store.
import { describe, expect, it } from 'vitest';
import { inboxWith, memoryHistory } from './testing';

async function phoneInbox(titles: string[]) {
  const history = memoryHistory();
  const made = await inboxWith(titles, { arrangement: { phone: () => true, follow: () => undefined }, history: history.host });
  const settle = async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
      await made.store.idle();
    }
  };
  await settle();
  return { ...made, history, settle };
}

describe('the selection mode on the phone (D80)', () => {
  it('[UI-85] Select starts with nothing selected; More keeps the mode, and Back closes its screen, then the mode, emptying the selection', async () => {
    const { store, ids, history, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    store.select(ids[0]!, 'replace');
    await store.run('selection.start');
    expect([store.state.selecting, store.state.selection]).toEqual([true, []]);
    store.select(ids[0]!, 'toggle');
    store.select(ids[1]!, 'toggle');
    await store.idle(); // a tap's select is queued (ADR 055)
    await store.runSelectionBar('detail.open');
    await settle();
    expect([store.phoneTop.value, store.state.selecting]).toEqual(['detail', true]);
    history.back();
    await settle();
    expect([store.phoneTop.value, store.state.selecting, store.state.selection.length]).toEqual(['main', true, 2]);
    history.back();
    await settle();
    expect([store.phoneTop.value, store.state.selecting, store.state.selection]).toEqual(['main', false, []]);
  });

  it('[UI-85] [UI-87] Done ends the mode, emptying the selection, and takes its history entry with it', async () => {
    const { store, ids, history, settle } = await phoneInbox(['Plan trip']);
    await store.run('selection.start');
    store.select(ids[0]!, 'toggle');
    await settle();
    const depth = history.depth();
    await store.run('selection.done');
    await settle();
    expect([store.state.selecting, store.state.selection, history.depth()]).toEqual([false, [], depth - 1]);
  });

  it('[UI-85] Complete acts on the selection and ends the mode in its job; opening another view ends it too', async () => {
    const { store, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    await store.run('selection.start');
    store.select(ids[0]!, 'toggle');
    store.select(ids[1]!, 'toggle');
    await store.idle();
    await store.runSelectionBar('task.toggleComplete');
    await settle();
    expect([store.state.selecting, store.state.selection, store.state.toast?.message]).toEqual([false, [], 'Completed 2 tasks']);
    await store.run('selection.start');
    await store.run('view.jump.2');
    expect(store.state.selecting).toBe(false);
  });

  it('[UI-85] Select and Done are the phone’s, each only where it applies: the view’s “⋯” offers Select, and not in the mode', async () => {
    const { store } = await phoneInbox(['Plan trip']);
    const offered = () => store.viewScreenMenu.value.map((i) => i.id).filter((id) => id === 'selection.start');
    expect(offered()).toEqual(['selection.start']);
    await store.run('selection.start');
    expect(offered()).toEqual([]);
    await store.run('selection.done');
    await store.run('selection.done');
    expect(store.state.selecting).toBe(false);
    const desktop = await inboxWith(['Plan trip']);
    await desktop.store.run('selection.start');
    expect(desktop.store.state.selecting).toBe(false);
  });
});

