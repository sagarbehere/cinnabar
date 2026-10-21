import { describe, expect, it } from 'vitest';
import { createTestStore, inboxWith } from './testing';

/** A menu as the person sees it: each item's words, key and separator. */
const shown = (items: readonly { label: string; keys?: string | undefined; separator?: boolean | undefined }[]) =>
  items.map((i) => [i.label, i.keys ?? null, i.separator === true]);


describe('the right-click menus (R-26, ADR 112)', () => {
  it('[UI-50] [UI-61] [CMD-18] a task row: New subtask, Move to…, Mark processed, Pin as view, then Delete task, each with its key', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip']);
    store.onRowContext(ids[0]!);
    await store.idle();
    expect(store.state.selection).toEqual(ids);
    expect(shown(store.contextMenu.value)).toEqual([
      ['New subtask', '⇧N', false], ['Move to…', 'M', false], ['Mark processed', 'E', false], ['Pin as view', null, false], ['Delete task', '⌫', true],
    ]);
    expect(faults).toEqual([]);
  });

  it('[UI-50] with nothing selected the task list has no menu', async () => {
    const { store } = await inboxWith(['Plan trip']);
    expect(store.state.selection).toEqual([]);
    expect(store.contextMenu.value).toEqual([]);
  });

  it('[UI-50] [CMD-18] inside a selection of several: the selection stays, and the menu offers Move to…, Mark processed and Delete N tasks', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book hotel']);
    store.select(ids[0]!, 'replace');
    store.select(ids[1]!, 'toggle');
    store.onRowContext(ids[0]!);
    await store.idle();
    expect([...store.state.selection].sort()).toEqual([...ids].sort());
    expect(shown(store.contextMenu.value)).toEqual([['Move to…', 'M', false], ['Mark processed', 'E', false], ['Delete 2 tasks', '⌫', true]]);
  });

  it('[UI-57] a built-in view: Edit view…, Reset view to default, Unpin from sidebar, then Delete view', async () => {
    const { store } = await createTestStore();
    await store.run('view.jump.1');
    expect(store.testing.view.value?.name).toBe('Inbox');
    expect(shown(store.viewMenu.value)).toEqual([
      ['Edit view…', null, false], ['Reset view to default', null, false], ['Unpin from sidebar', null, false], ['Delete view', null, true],
    ]);
  });

  it('[UI-57] your own view, opened by its right-click: no Reset', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.pinAsView', { groupId: null }, store.on(ids)); // as a pick of "No group" runs it
    const own = store.state.views.find((v) => v.name === 'Plan trip');
    expect(own).toBeDefined();
    await store.onViewContext(own!.id);
    await store.idle();
    expect(store.testing.view.value?.id).toBe(own!.id);
    expect(shown(store.viewMenu.value)).toEqual([['Edit view…', null, false], ['Unpin from sidebar', null, false], ['Delete view', null, true]]);
  });

  it('[UI-57] [VIEW-02] with no view at all (every one deleted, none written into this account) the sidebar has no menu', async () => {
    const { store } = await createTestStore({ newAccount: false });
    expect(store.state.views).toEqual([]);
    expect(store.viewMenu.value).toEqual([]);
  });

  it('[UI-63] [CMD-32] a Trash row: Restore and Delete forever, with their keys', async () => {
    const { store } = await createTestStore();
    expect(shown(store.trashCommands.value)).toEqual([['Restore', 'R', false], ['Delete forever', '⌫', false]]);
  });
});
