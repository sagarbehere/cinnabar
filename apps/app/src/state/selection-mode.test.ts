// [UI-85] ADR 173 decision 4, D80: the selection mode, in the store, here in the phone's arrangement (D96: under a finger too, `menus.test.ts`).
import { describe, expect, it } from 'vitest';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { inboxWith, memoryHistory } from './testing';

async function phoneInbox(titles: string[]) {
  const history = memoryHistory();
  let arrangementChanged: (phone: boolean) => void = () => undefined;
  const made = await inboxWith(titles, {
    arrangement: { phone: () => true, follow: (listener) => void (arrangementChanged = listener) },
    history: history.host,
  });
  const settle = async () => {
    for (let i = 0; i < 10; i++) {
      await Promise.resolve();
      await made.store.testing.idle();
    }
  };
  await settle();
  return { ...made, history, settle, arrangementChanged: (phone: boolean) => arrangementChanged(phone) };
}

describe('the selection mode on the phone (D80)', () => {
  it('[UI-85] Select starts with nothing selected; More keeps the mode, and Back closes its screen, then the mode, emptying the selection', async () => {
    const { store, ids, history, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    store.testing.select(ids[0]!, 'replace');
    await store.run('selection.start');
    expect([store.state.selecting, store.state.selection]).toEqual([true, []]);
    store.testing.select(ids[0]!, 'toggle');
    store.testing.select(ids[1]!, 'toggle');
    await store.testing.idle(); // a tap's select is queued (ADR 055)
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
    store.testing.select(ids[0]!, 'toggle');
    await settle();
    const depth = history.depth();
    await store.run('selection.done');
    await settle();
    expect([store.state.selecting, store.state.selection, history.depth()]).toEqual([false, [], depth - 1]);
  });

  it('[UI-85] Complete acts on the selection and ends the mode in its job; opening another view ends it too', async () => {
    const { store, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    store.testing.select(ids[1]!, 'toggle');
    await store.testing.idle();
    await store.runSelectionBar('task.toggleComplete');
    await settle();
    expect([store.state.selecting, store.state.selection, store.state.toast?.message]).toEqual([
      false,
      [],
      'Completed 2 tasks',
    ]);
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

  it('[UI-85] [UI-48] a command run from elsewhere (the palette, a row’s menu) keeps the mode, and selects nothing in place of what left (review F1 of b0510f9)', async () => {
    const { store, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel', 'Pack']);
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    store.testing.select(ids[1]!, 'toggle');
    await store.testing.idle();
    await store.run('task.toggleComplete');
    await settle();
    expect([store.state.selecting, store.state.selection]).toEqual([true, []]);
  });

  it('[UI-85] Select only with the list itself on top: not over a task’s screen, Settings or the Trash (review F2 of b0510f9)', async () => {
    const { store } = await phoneInbox(['Plan trip']);
    const offered = () => store.viewScreenMenu.value.some((i) => i.id === 'selection.start');
    await store.run('task.new', { title: 'Book hotel' }); // made here, so loaded: its screen shows
    await store.run('detail.open');
    expect(store.phoneTop.value).toBe('detail');
    expect(offered()).toBe(false);
    await store.run('detail.close');
    expect(offered()).toBe(true);
    await store.run('trash.open');
    expect(offered()).toBe(false);
    await store.runKey('Escape'); // the Trash closes
    expect(offered()).toBe(true);
    await store.run('settings.open');
    expect(offered()).toBe(false);
  });

  it('[UI-85] the views screen and the desktop’s arrangement end the mode, emptying the selection (review F4 of b0510f9)', async () => {
    const { store, ids, settle, arrangementChanged } = await phoneInbox(['Plan trip']);
    const selectOne = async () => {
      await store.run('selection.start');
      store.testing.select(ids[0]!, 'toggle');
      await settle();
      expect([store.state.selecting, store.state.selection]).toEqual([true, ids.slice(0, 1)]);
    };
    await selectOne();
    await store.run('view.showViews');
    expect([store.state.selecting, store.state.selection]).toEqual([false, []]);
    await store.run('view.jump.1');
    await selectOne();
    arrangementChanged(false);
    await settle();
    expect([store.state.phone, store.state.selecting, store.state.selection]).toEqual([false, false, []]);
  });
  it('[UI-85] only a tap, a right-click or Select all changes the selection in the mode: ↓ ⇧↓, a row’s chevron and a task made keep what was chosen (R-287)', async () => {
    const { store, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel', 'Pack']);
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    await settle();
    await store.runKey('ArrowDown');
    await settle();
    expect([store.state.selection, store.state.activeId]).toEqual([ids.slice(0, 1), ids[1]]);
    await store.runKey('Shift+ArrowDown');
    await settle();
    expect([store.state.selection, store.state.activeId]).toEqual([ids.slice(0, 1), ids[2]]);
    await store.run('task.new', { title: 'Call mum' });
    await settle();
    expect(store.state.selection).toEqual(ids.slice(0, 1));
    await store.runControl('tree.expand', { row: ids[1]! }); // a row's chevron: its row, nothing selected
    await settle();
    expect(store.state.selection).toEqual(ids.slice(0, 1));
    store.onRowContext(ids[2]!);
    await settle();
    expect([store.state.selecting, store.state.selection]).toEqual([true, [ids[0], ids[2]]]);
    expect(store.contextMenu.value.find((i) => i.id === 'task.delete')?.label).toBe('Delete 2 tasks');
    await store.run('selection.all');
    expect(store.state.selection.length).toBe(4);
  });

  it('[UI-85] a task picked in the palette ends the mode and opens alone (R-287, D81)', async () => {
    const { store, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    await settle();
    await store.run('palette.open');
    await store.onPick({ kind: 'task', id: ids[1]! });
    await settle();
    expect([store.state.selecting, store.state.selection, store.phoneTop.value]).toEqual([
      false,
      ids.slice(1, 2),
      'detail',
    ]);
  });
  it('[UI-85] [CMD-26] the bar says Reopen when every selected task is done, as the pane for several does (R-289)', async () => {
    const { store, core, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    await store.run('palette.open');
    await store.onPick({ kind: 'view', id: store.state.views.find((v) => v.name === 'All tasks')!.id }); // lists done tasks too
    await settle();
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    store.testing.select(ids[1]!, 'toggle');
    await settle();
    const label = () => store.selectionBar.value.find((i) => i.id === 'task.toggleComplete')?.label;
    expect(label()).toBe('Complete');
    for (const id of ids)
      await writtenElsewhere(core, 'task', id, { status: 'done', completed_at: '2026-10-30T09:00:00.000Z' });
    await settle();
    expect([store.state.selection.length, label()]).toEqual([2, 'Reopen']);
  });

  it('[UI-85] Move to… cancelled keeps the mode and its selection; picked, it moves them and ends the mode (R-290)', async () => {
    const { store, ids, settle } = await phoneInbox(['Plan trip', 'Book hotel']);
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    await settle();
    await store.runSelectionBar('task.moveTo');
    await settle();
    expect([store.state.picker?.kind, store.state.selecting, store.state.selection]).toEqual([
      'move',
      true,
      ids.slice(0, 1),
    ]);
    await store.runKey('Escape');
    await settle();
    expect([store.state.picker, store.state.selecting, store.state.selection]).toEqual([null, true, ids.slice(0, 1)]);
    await store.runSelectionBar('task.moveTo');
    await settle();
    await store.onPick({ kind: 'task', id: ids[1]! });
    await settle();
    expect([store.state.selecting, store.state.selection]).toEqual([false, []]);
    expect(store.state.rows.get(ids[0]!)?.parent_id).toBe(ids[1]);
  });

  it('[UI-85] [TREE-11] Complete’s question cancelled keeps the mode; answered, it completes and ends the mode (R-290)', async () => {
    const { store, core, ids, settle } = await phoneInbox(['Plan trip']);
    await core.task({ title: 'Book hotel', parentId: ids[0]! });
    await settle();
    await store.run('selection.start');
    store.testing.select(ids[0]!, 'toggle');
    await settle();
    await store.runSelectionBar('task.toggleComplete');
    await settle();
    expect([!!store.state.ask, store.state.selecting]).toEqual([true, true]);
    await store.answerAsk(null);
    await settle();
    expect([store.state.ask, store.state.selecting, store.state.selection]).toEqual([null, true, ids.slice(0, 1)]);
    await store.runSelectionBar('task.toggleComplete');
    await settle();
    await store.answerAsk('all');
    await settle();
    expect([store.state.selecting, store.state.selection]).toEqual([false, []]);
  });
});
