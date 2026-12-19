import { describe, expect, it } from 'vitest';
import { ref } from 'vue';
import { createTestStore, inboxWith, jumpTo } from './testing';

/** A menu as the person sees it: each item's words, key and separator. */
const shown = (items: readonly { label: string; keys?: string | undefined; separator?: boolean | undefined }[]) =>
  items.map((i) => [i.label, i.keys ?? null, i.separator === true]);
/** [UI-57] [UI-114] Each item's words, and whether it is disabled. */
const offered = (items: readonly { label: string; disabled?: boolean | undefined }[]) =>
  items.map((i) => [i.label, i.disabled === true]);

describe('the right-click menus (R-26, ADR 112)', () => {
  it('[UI-50] [UI-61] [CMD-18] [CMD-58] [CMD-64] a task row: New subtask, Move to…, Repeat…, Mark processed, Make reminder, Copy link, Pin as view, then Delete task, each with its key', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip']);
    await store.rowsInView(ids); // drawn: Skip this one and Remove repeat are known not to apply
    store.onRowContext(ids[0]!);
    await store.idle();
    expect(store.state.selection).toEqual(ids);
    expect(shown(store.contextMenu.value)).toEqual([
      ['New subtask', '⇧N', false],
      ['Move to…', 'M', false],
      ['Repeat…', 'R', false],
      ['Mark processed', 'E', false],
      ['Make reminder', 'B', false], // [UI-123] [CMD-63]
      ['Copy link', '⌥C', false], // [CMD-64]
      ['Pin as view', null, false],
      ['Delete task', '⌫', true],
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
    await store.rowsInView(ids);
    store.select(ids[0]!, 'replace');
    store.select(ids[1]!, 'toggle');
    store.onRowContext(ids[0]!);
    await store.idle();
    expect([...store.state.selection].sort()).toEqual([...ids].sort());
    expect(shown(store.contextMenu.value)).toEqual([
      ['Move to…', 'M', false],
      ['Repeat…', 'R', false],
      ['Mark processed', 'E', false],
      ['Make reminder', 'B', false],
      ['Delete 2 tasks', '⌫', true],
    ]);
  });

  it('[UI-50] [CMD-18] ADR 195: Mark processed only for a task in the Inbox by its field: not in All tasks for one that isn’t, there for one that is', async () => {
    const { store, core, faults } = await createTestStore();
    const filed = await core.task({ title: 'Renew passport', inbox: false }); // filed: out of the Inbox
    const captured = await core.task({ title: 'Call plumber', inbox: true, do_date: '2026-09-30' }); // captured, then given a date
    await jumpTo(store, 'All tasks');
    await store.rowsInView([filed, captured]); // the list draws them: their rows are loaded
    const labels = async (id: string) => {
      store.onRowContext(id);
      await store.idle();
      return store.contextMenu.value.map((i) => i.label);
    };
    expect(await labels(filed)).toEqual([
      'New subtask',
      'Move to…',
      'Repeat…',
      'Make reminder',
      'Copy link',
      'Pin as view',
      'Delete task',
    ]);
    expect(await labels(captured)).toContain('Mark processed');
    expect(await labels(await core.task({ title: 'Not drawn yet' }))).toContain('Mark processed'); // not loaded: unknown, offered
    expect(faults).toEqual([]);
  });

  it('[UI-57] [VIEW-01] a built-in view: Edit view…, Change icon…, Reset view to default, Move view up and down (up disabled for the first), Unpin from sidebar, then Delete view', async () => {
    const { store } = await createTestStore();
    await store.run('view.jump.1');
    expect(store.testing.view.value?.name).toBe('Inbox');
    expect(shown(store.viewMenu.value)).toEqual([
      ['Edit view…', null, false],
      ['Change icon…', null, false],
      ['Reset view to default', null, false],
      ['Move view up', null, false],
      ['Move view down', null, false],
      ['Unpin from sidebar', null, false],
      ['Delete view', null, true],
    ]);
    expect(offered(store.viewMenu.value).filter(([, off]) => off)).toEqual([['Move view up', true]]); // the first built-in view
  });

  it('[UI-57] your own view, opened by its right-click: no Reset', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.pinAsView', { groupId: null }, store.on(ids)); // as a pick of "No group" runs it
    const own = store.state.views.find((v) => v.name === 'Plan trip');
    expect(own).toBeDefined();
    await store.onViewContext(own!.id);
    await store.idle();
    expect(store.testing.view.value?.id).toBe(own!.id);
    expect(offered(store.viewMenu.value)).toEqual([
      ['Edit view…', false],
      ['Change icon…', false],
      ['Move view to sidebar group…', false], // [UI-57] ADR 218: your view's
      ['Move view up', true], // the only one in Saved views
      ['Move view down', true],
      ['Unpin from sidebar', false],
      ['Delete view', false],
    ]);
    expect(store.viewScreenMenu.value.map((i) => i.label)).not.toContain('Move view up'); // not in the view's "⋯" ([UI-04])
  });

  it('[UI-114] a right-click on a sidebar group’s heading: its menu, nothing opened; Move up disabled for the first group; its items run on it', async () => {
    const { store, faults } = await createTestStore();
    for (const name of ['Home', 'Work']) await store.run('group.create', { name });
    const [home, work] = store.state.groups.map((g) => g.id) as [string, string];
    for (const [name, group] of [
      ['Errands', home],
      ['Standup', work],
    ] as const) {
      await store.run('view.save', { view: { name, filter: { all: [] } } });
      const view = store.state.views.find((v) => v.name === name)!.id;
      await store.runControl('view.moveToGroup', { view, args: { group } }); // the sidebar shows a group with views
    }
    await store.run('view.jump.1');
    store.onGroupContext(home);
    expect(store.testing.view.value?.name).toBe('Inbox'); // not opened
    expect(shown(store.viewMenu.value)).toEqual([
      ['Rename sidebar group…', null, false],
      ['Move sidebar group up', null, false],
      ['Move sidebar group down', null, false],
      ['Delete sidebar group', null, true],
    ]);
    expect(offered(store.viewMenu.value).filter(([, off]) => off)).toEqual([['Move sidebar group up', true]]);
    await store.runViewMenu('group.moveDown');
    await store.idle();
    expect(store.state.groups.map((g) => g.id)).toEqual([work, home]);
    store.menuShown('view', false); // closed: the next menu is for what is pressed then
    expect(store.state.menuGroup).toBeNull();
    await store.onViewContext(store.state.views.find((v) => v.name === 'Today')!.id);
    expect(store.viewMenu.value.map((i) => i.label)).toContain('Edit view…'); // a view's again
    expect(faults).toEqual([]);
  });

  it('[UI-57] [VIEW-02] with no view at all (every one deleted, none written into this account) the sidebar has no menu', async () => {
    const { store } = await createTestStore({ newAccount: false });
    expect(store.state.views).toEqual([]);
    expect(store.viewMenu.value).toEqual([]);
  });

  it('[UI-63] [CMD-32] a Trash row: Restore and Delete forever, with their keys', async () => {
    const { store } = await createTestStore();
    expect(shown(store.trashCommands.value)).toEqual([
      ['Restore', 'R', false],
      ['Delete forever', '⌫', false],
    ]);
  });

  const phone = { arrangement: { phone: () => true, follow: () => undefined } };

  it('[UI-26] [UI-85] R-316, D96: an iPad under a finger, in the desktop’s arrangement: Select is offered, a row’s menu has the moves, and a trackpad attached ends the mode', async () => {
    let follow: (finger: boolean) => void = () => undefined;
    const { store, core } = await createTestStore({
      pointer: { finger: () => true, follow: (l) => void (follow = l) },
    });
    await jumpTo(store, 'All tasks');
    const [a] = [await core.task({ title: 'Plan trip' }), await core.task({ title: 'Call mum' })];
    await store.idle();
    await store.onRowContext(a!);
    await store.idle();
    expect(shown(store.contextMenu.value).map(([label]) => label)).toEqual(
      expect.arrayContaining(['Indent', 'Outdent']),
    );
    expect(store.viewScreenMenu.value.map((i) => i.label)).toContain('Select');
    await store.run('detail.open'); // the pane beside the list, not over it as on the phone (review F3 of da621b1)
    expect(store.viewScreenMenu.value.map((i) => i.label)).toContain('Select');
    await store.run('selection.start');
    store.select(a!, 'toggle');
    await store.idle();
    expect([store.state.selecting, store.state.selection]).toEqual([true, [a]]);
    follow(false); // a trackpad attached: neither the phone's arrangement nor a finger
    await store.idle();
    expect([store.state.finger, store.state.selecting, store.state.selection]).toEqual([false, false, []]);
    expect(store.viewScreenMenu.value.map((i) => i.label)).not.toContain('Select');
  });

  it('[UI-26] with a mouse in the desktop’s arrangement a row’s menu has no moves: a drag makes them', async () => {
    const { store, core } = await createTestStore();
    await jumpTo(store, 'All tasks');
    const a = await core.task({ title: 'Plan trip' });
    await store.idle();
    await store.onRowContext(a);
    await store.idle();
    expect(shown(store.contextMenu.value).map(([label]) => label)).not.toContain('Indent');
  });

  it('[UI-83] on the phone a long-press on a view opens that view’s menu without opening it; its items are its own, and run on it', async () => {
    const { store, faults } = await createTestStore(phone);
    await store.run('view.jump.1'); // the Inbox open, under the views screen
    const today = store.state.views.find((v) => v.name === 'Today')!;
    await store.onViewContext(today.id);
    await store.idle();
    expect(store.testing.view.value?.name).toBe('Inbox'); // not opened
    expect(shown(store.viewMenu.value).map(([label]) => label)).toEqual([
      'Edit view…',
      'Change icon…',
      'Reset view to default',
      'Move view up',
      'Move view down',
      'Unpin from sidebar',
      'Delete view',
    ]);
    await store.runViewMenu('view.unpin');
    await store.idle();
    expect([
      store.state.views.find((v) => v.id === today.id)?.pinned,
      store.state.views.find((v) => v.name === 'Inbox')?.pinned,
    ]).toEqual([false, true]);
    store.menuShown('view', false); // the menu closed: the next is for the view pressed then
    expect(store.state.menuView).toBeNull();
    expect(faults).toEqual([]);
  });

  it('[UI-83] the view pressed gone while its menu is open: the menu has nothing, and an item chosen runs nothing', async () => {
    const { store } = await createTestStore(phone);
    await store.run('view.jump.1');
    const today = store.state.views.find((v) => v.name === 'Today')!;
    await store.onViewContext(today.id);
    await store.runViewMenu('view.delete'); // it goes, as a sync deleting it would make it go
    await store.idle();
    expect(store.viewMenu.value).toEqual([]);
    await store.runViewMenu('view.unpin');
    await store.idle();
    expect(store.state.views.find((v) => v.name === 'Inbox')?.pinned).toBe(true); // not the open one instead
  });

  it('[UI-123] [CMD-63] the row’s menu says what B would make of the selection: on a reminder, Make task', async () => {
    const { store, ids } = await inboxWith(['Dentist']);
    await store.rowsInView(ids);
    store.onRowContext(ids[0]!);
    await store.idle();
    await store.run('task.toggleKind');
    await store.idle();
    expect(store.contextMenu.value.map((i) => i.label)).toContain('Make task');
    expect(store.contextMenu.value.map((i) => i.label)).not.toContain('Make reminder');
  });

  it('[UI-26] on the phone a row’s menu has a drag’s results after Move to…: Indent and Outdent, and Move up and Move down in a manual sort', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book hotel'], phone);
    await store.rowsInView(ids);
    store.onRowContext(ids[1]!);
    await store.idle();
    expect(store.contextMenu.value.map((i) => i.label)).toEqual([
      'New subtask',
      'Move to…',
      'Repeat…',
      'Indent',
      'Outdent',
      'Mark processed',
      'Make reminder',
      'Copy link',
      'Pin as view',
      'Delete task',
    ]);
    await store.run('view.jump.4'); // Anytime, sorted by hand
    store.onRowContext(ids[1]!);
    await store.idle();
    expect(store.contextMenu.value.map((i) => i.label)).toContain('Move up among siblings');
    expect(store.contextMenu.value.map((i) => i.label)).toContain('Move down among siblings');
  });

  it('[UI-24] [CMD-15] [CMD-55] a view’s screen’s “⋯”: Edit view…, Group by…, Change icon…, Quick filter and Select ([UI-85]), Collapse all and Expand all, Undo and Redo while there is something to undo or redo, then the view’s other commands', async () => {
    const { store, ids } = await inboxWith(['Plan trip'], phone);
    await store.run('view.jump.1'); // Inbox, built in
    store.menuShown('list', true); // opened once: the one computed follows the history while it is open (`undo-history.ts`)
    const items = () => shown(store.viewScreenMenu.value);
    // Each item's label, and whether a separator comes before it: the list's commands, then the view's.
    const listItems = [
      ['Edit view…', false],
      ['Group by…', false],
      ['Change icon…', false],
      ['Quick filter', false],
      ['Select', false],
      ['Collapse all', true],
      ['Expand all', false],
    ];
    const viewItems = [
      ['Reset view to default', true],
      ['Unpin from sidebar', false],
      ['Delete view', true],
    ];
    expect(items().map(([label, , separator]) => [label, separator])).toEqual([...listItems, ...viewItems]);
    await store.run('task.toggleComplete', undefined, store.on(ids));
    expect(items().map(([label, , separator]) => [label, separator])).toEqual([
      ...listItems,
      ['Undo', true],
      ...viewItems,
    ]);
    await store.run('edit.undo');
    expect(items().map(([label]) => label)).toEqual([
      'Edit view…',
      'Group by…',
      'Change icon…',
      'Quick filter',
      'Select',
      'Collapse all',
      'Expand all',
      'Redo',
      'Reset view to default',
      'Unpin from sidebar',
      'Delete view',
    ]);
    expect(store.state.menu).toBe('list'); // Back closes it first (`phone-history.ts`)
  });
});

describe('[UI-86] key glyphs after a touch (ADR 173 decision 7, D78)', () => {
  it('[UI-86] [UI-61] while the glyphs are hidden the menu, the palette and the sidebar show no keys; a key brings them back to what is drawn', async () => {
    const glyphs = ref(false);
    const { store, ids } = await inboxWith(['Plan trip'], { keyGlyphs: () => glyphs.value });
    await store.rowsInView(ids);
    store.onRowContext(ids[0]!);
    await store.idle();
    expect(store.contextMenu.value.map((i) => i.keys)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(store.sidebar.value.builtin.map((v) => v.keys).filter(Boolean)).toEqual([]);
    expect(store.keyOf('keys:Mod+Enter')).toBeUndefined();
    glyphs.value = true; // a key pressed: the computed menu follows, with no new command
    expect(store.contextMenu.value.map((i) => i.keys)).toEqual(['⇧N', 'M', 'R', 'E', 'B', '⌥C', undefined, '⌫']);
    expect(store.sidebar.value.builtin[0]?.keys).toBe('⌘1');
    expect(store.keyOf('keys:Mod+Enter')).toBe('⌘⏎'); // a key written out, through the same formatter (R-281)
    glyphs.value = false;
    await store.run('palette.open');
    expect(store.pickerProps()!.items.filter((i) => 'hint' in i)).toEqual([]);
  });
});
