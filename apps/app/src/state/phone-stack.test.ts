// [UI-83] [UI-84] [UI-87] ADR 172: the phone's stack, as the store keeps it: which screen is on top.
import { describe, expect, it } from 'vitest';
import { createDefaultRegistry } from '@cinnabar/core';
import { readTask } from '@cinnabar/core/testing';
import { createTestStore, inboxWith, memoryHistory, selectedKeyOf } from './testing';

/** A store in the phone's arrangement, and how to turn the phone (the window's size changing). */
async function phoneStoreWithCore() {
  const { store, core } = await createTestStore({ arrangement: { phone: () => true, follow: () => undefined } });
  return { store, core };
}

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

  it('[UI-83] [UI-84] the iPhone check’s P2: the views screen marks the view opened, and the list the task opened, before the screen over it comes', async () => {
    let paint = () => {};
    let held = false;
    const { store } = await createTestStore({
      arrangement: { phone: () => true, follow: () => undefined },
      painted: () => (held ? new Promise<void>((r) => (paint = r)) : Promise.resolve()),
    });
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('view.showViews');
    const [first] = store.state.views.filter((v) => v.id !== store.state.viewId);
    held = true;
    const opened = store.openFromSidebar(first!.id);
    await new Promise((r) => setTimeout(r, 0));
    expect([store.state.viewId, store.phoneTop.value]).toEqual([first!.id, 'views']); // marked, still painting
    paint();
    await opened;
    expect(store.phoneTop.value).toBe('main');
    held = false;
    await store.run('view.showViews');
    held = true;
    const byKey = store.run('view.jump.1'); // ⌘1, the Inbox: every way of opening a view goes through its owner
    await new Promise((r) => setTimeout(r, 0));
    expect(store.phoneTop.value).toBe('views');
    paint();
    await byKey;
    held = false;
    await store.openFromSidebar(store.state.views.find((v) => v.name === 'All tasks')!.id);
    const task = store.state.outline[0]!.id;
    held = true;
    store.testing.openRow(task); // a tap on the row
    await new Promise((r) => setTimeout(r, 0));
    expect([store.state.selection, store.phoneTop.value]).toEqual([[task], 'main']); // selected, its screen not yet over it
    paint();
    await store.testing.idle();
    expect(store.phoneTop.value).toBe('detail');
  });

  it('[UI-87] P2 in Settings (the owner, 2026-11-14): a list’s item, a built-in field or a property, is marked and painted before its panel’s screen comes', async () => {
    let paint = () => {};
    let held = false;
    const { store } = await createTestStore({
      arrangement: { phone: () => true, follow: () => undefined },
      painted: () => (held ? new Promise<void>((r) => (paint = r)) : Promise.resolve()),
    });
    await store.run('property.create', { key: 'area', name: 'Area', type: 'text' });
    await store.openSettings('properties');
    await store.testing.idle();
    held = true;
    store.settings.actions.selectBuiltin('due_date');
    await new Promise((r) => setTimeout(r, 0));
    expect([store.state.settings.selectedBuiltin, store.state.settings.phoneScreen]).toEqual(['due_date', 'section']); // marked, still painting
    paint();
    await store.testing.idle();
    expect(store.state.settings.phoneScreen).toBe('panel');
    held = false;
    await store.run('app.back');
    await store.testing.idle();
    held = true;
    store.settings.actions.select(
      store.state.settings.selectedProperty ?? store.settings.editableProperties.value[0]!.id,
    ); // a property of yours, the same way
    await new Promise((r) => setTimeout(r, 0));
    expect(store.state.settings.phoneScreen).toBe('section');
    paint();
    await store.testing.idle();
    expect(store.state.settings.phoneScreen).toBe('panel');
  });

  it('[UI-87] [PROP-03] P2 in Settings (review F3 of ae731b6): a property just made is marked and painted before its panel’s screen comes', async () => {
    let paint = () => {};
    let held = false;
    const { store } = await createTestStore({
      arrangement: { phone: () => true, follow: () => undefined },
      painted: () => (held ? new Promise<void>((r) => (paint = r)) : Promise.resolve()),
    });
    await store.openSettings('properties');
    await store.testing.idle();
    held = true;
    const made = store.run('property.create', { key: 'area', name: 'Area', type: 'text' });
    await new Promise((r) => setTimeout(r, 20));
    expect([selectedKeyOf(store), store.state.settings.phoneScreen]).toEqual(['area', 'section']); // marked, still painting
    paint();
    await made;
    await store.testing.idle();
    expect(store.state.settings.phoneScreen).toBe('panel');
  });

  it('[UI-85] [UI-87] P2 (review F1 of ae731b6): Select clears the mark and the list is painted before the selection mode and its entry come', async () => {
    let paint = () => {};
    let held = false;
    const { store, ids } = await inboxWith(['Plan trip'], {
      arrangement: { phone: () => true, follow: () => undefined },
      painted: () => (held ? new Promise<void>((r) => (paint = r)) : Promise.resolve()),
    });
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    held = true;
    const started = store.run('selection.start');
    await new Promise((r) => setTimeout(r, 20));
    expect([store.state.selection, store.state.selecting]).toEqual([[], false]); // nothing marked, still painting
    paint();
    await started;
    expect(store.state.selecting).toBe(true);
  });

  it('[UI-50] [UI-83] P2 (B-149): a lifted row let go is selected and painted before its menu opens; a row already selected waits for nothing', async () => {
    let paint = () => {};
    let held = false;
    let paints = 0;
    const { store, ids } = await inboxWith(['Plan trip', 'Book train'], {
      arrangement: { phone: () => true, follow: () => undefined },
      painted: () => (paints++, held ? new Promise<void>((r) => (paint = r)) : Promise.resolve()),
    });
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    held = true;
    let ready = false;
    const menu = store.rowMenuReady(ids[1]!).then(() => (ready = true));
    await new Promise((r) => setTimeout(r, 20));
    expect([store.state.selection, ready]).toEqual([[ids[1]], false]); // marked, still painting: no menu yet
    paint();
    await menu;
    expect(ready).toBe(true);
    paints = 0;
    await store.rowMenuReady(ids[1]!); // held still: it resolves only if nothing waits
    expect([store.state.selection, paints]).toEqual([[ids[1]], 0]);
  });

  it('[UI-50] [UI-63] [UI-83] P2 (B-149): a long-press on a Trash row selects it, painted so before its menu opens', async () => {
    let paint = () => {};
    let held = false;
    const { store, ids } = await inboxWith(['Plan trip', 'Book train'], {
      arrangement: { phone: () => true, follow: () => undefined },
      painted: () => (held ? new Promise<void>((r) => (paint = r)) : Promise.resolve()),
    });
    for (const id of ids) await store.run('task.delete', undefined, store.testing.on([id]));
    await store.run('trash.open');
    await store.trashActions.menuReady(ids[0]!);
    held = true;
    let ready = false;
    const menu = store.trashActions.menuReady(ids[1]!).then(() => (ready = true));
    await new Promise((r) => setTimeout(r, 20));
    expect([store.state.trash.selected, ready]).toEqual([ids[1], false]); // marked, still painting: no menu yet
    paint();
    await menu;
    expect(ready).toBe(true);
  });

  it('[UI-83] P2: a view picked in the palette from the views screen: back over the palette’s entry, the paint, then a fresh entry for its list (review F1 of 73107e2)', async () => {
    const memory = memoryHistory();
    const calls: string[] = [];
    const { store } = await createTestStore({
      arrangement: { phone: () => true, follow: () => undefined },
      history: {
        ...memory.host,
        push: (depth) => (calls.push(`push ${depth}`), memory.host.push(depth)),
        go: (delta) => (calls.push(`go ${delta}`), memory.host.go(delta)),
      },
      painted: async () => void calls.push('painted'),
    });
    await store.run('view.showViews');
    await store.run('palette.open');
    const view = store.state.views.find((v) => v.id !== store.state.viewId)!;
    calls.length = 0;
    await store.onPick({ kind: 'view', id: view.id });
    await store.testing.idle();
    expect(calls).toEqual(['go -1', 'painted', 'push 1']); // the list's entry is added after the views screen is painted with the view marked
    expect([store.state.viewId, store.phoneTop.value]).toEqual([view.id, 'main']);
  });

  it('[UI-84] a task’s screen over the list: the side pane’s, as its owner says, so Help’s pane shows too; closing it goes back', async () => {
    const { store } = await phoneStore();
    await store.run('task.new', { title: 'Plan trip' });
    await store.run('detail.open');
    expect(store.phoneTop.value).toBe('detail');
    await store.run('detail.close');
    expect(store.phoneTop.value).toBe('main');
    await store.run('help.filterSyntax');
    expect(store.phoneTop.value).toBe('detail');
  });

  it('[UI-87] Settings over the screen it was opened from: from the views screen, closing it shows the views again', async () => {
    const { store } = await phoneStore();
    await store.run('view.showViews');
    await store.run('settings.open');
    expect([store.phoneTop.value, store.state.screen]).toEqual(['main', 'settings']);
    await store.closeScreen();
    expect(store.phoneTop.value).toBe('views');
    await store.run('settings.open');
    await store.run('view.showViews');
    expect([store.phoneTop.value, store.state.screen]).toEqual(['views', 'list']);
  });

  it('[UI-83] a command from the views screen that opens something of the list’s brings the list forward: New task, the quick filter (review F2 of f58b171)', async () => {
    const { store } = await phoneStore();
    await store.run('view.showViews');
    await store.run('task.new');
    expect([store.phoneTop.value, store.state.entry !== null]).toEqual(['main', true]);
    await store.run('view.showViews');
    await store.run('view.quickFilter');
    expect(store.phoneTop.value).toBe('main');
  });

  it('[UI-83] Show views clears the list’s selection, so nothing acts on a list not shown; Show tag… on the open view brings the list forward (review F1 of 31e10c6)', async () => {
    const { store } = await phoneStore();
    await store.run('task.new', { title: 'Plan trip #travel' });
    await store.run('selection.all');
    expect(store.state.selection.length).toBeGreaterThan(0);
    await store.run('view.showViews');
    expect(store.state.selection).toEqual([]);
    for (const keys of ['Mod+A', 'ArrowDown', 'J', 'Shift+ArrowDown']) await store.runKey(keys); // the list's keys, from the views screen
    await store.run('selection.all'); // and the palette's
    expect(store.state.selection).toEqual([]); // nothing selected on a list not shown
    await store.run('tag.show', { tag: 'travel' });
    expect(store.phoneTop.value).toBe('main');
    await store.run('view.showViews');
    await store.run('tag.show', { tag: 'travel' }); // the same view, the tag shown again
    expect(store.phoneTop.value).toBe('main');
  });

  it('[UI-83] a task picked from Quick find on the views screen opens over it; closed again, no task command acts on it (review F1 of b5d214a)', async () => {
    const { store, core } = await phoneStoreWithCore();
    await store.run('task.new', { title: 'Plan trip' });
    const id = store.state.selection[0]!; // a task made is selected ([CMD-19])
    await store.run('view.showViews');
    await store.run('palette.open');
    await store.onPick({ kind: 'task', id });
    expect(store.phoneTop.value).toBe('detail');
    await store.runKey('Escape');
    expect(store.phoneTop.value).toBe('views');
    await store.runKey('X'); // complete, on a task not shown
    expect((await readTask(core, id)).status).toBe('open');
  });

  it('[UI-83] on the views screen, no command’s key acts on the list not shown: every key the registry binds (R-253)', async () => {
    const { store, core, ids } = await inboxWith(['Plan trip', 'Book hotel'], {
      arrangement: { phone: () => true, follow: () => undefined },
    });
    await store.run('selection.all');
    const before = await Promise.all(ids.map((id) => readTask(core, id)));
    const keys = [
      ...new Set(
        createDefaultRegistry()
          .all()
          .flatMap((c) => (c.keys ?? []).map((k) => k.keys)),
      ),
    ];
    expect(keys.length).toBeGreaterThan(30);
    await store.run('view.showViews');
    // [CMD-51] the list's own moves (the registry's `selection.*` and `tree.*`, and Space's pane) are the page's there: they scroll the views
    const listKeys = createDefaultRegistry()
      .all()
      .filter((c) => /^(selection|tree)\./.test(c.id) || c.id === 'detail.open')
      .flatMap((c) => (c.keys ?? []).map((k) => k.keys));
    expect(listKeys.length).toBeGreaterThan(6);
    for (const key of listKeys) expect(store.takesKey(key), key).toBe(false);
    for (const key of keys) {
      await store.run('view.showViews'); // back to the views screen, whatever the last key opened
      await store.runKey(key);
      expect(store.state.selection, key).toEqual([]);
    }
    expect(await Promise.all(ids.map((id) => readTask(core, id)))).toEqual(before);
  });

  it('[UI-83] on the views screen, no command the palette offers acts on the list not shown: every one it offers, picked (R-253, review F1 of 22c1d5a)', async () => {
    const { store, core, ids } = await inboxWith(['Plan trip', 'Book hotel'], {
      arrangement: { phone: () => true, follow: () => undefined },
    });
    await store.run('selection.all');
    const before = await Promise.all(ids.map((id) => readTask(core, id)));
    await store.run('view.showViews');
    await store.run('palette.open');
    const offered = store
      .pickerProps()!
      .items.flatMap((i) => ('pick' in i && i.pick.kind === 'command' ? [i.pick.id] : []));
    expect(offered.length).toBeGreaterThan(10);
    for (const id of offered) {
      for (let i = 0; i < 3; i++) await store.runKey('Escape'); // whatever the last one opened
      await store.run('view.showViews');
      await store.run('palette.open');
      await store.onPick({ kind: 'command', id });
      expect(store.state.selection, id).toEqual([]);
    }
    expect(await Promise.all(ids.map((id) => readTask(core, id)))).toEqual(before);
  });

  it('[UI-67] [UI-83] Show views from the palette, over the view editor with unsaved changes, asks first (review F1 of f58b171)', async () => {
    const { store } = await phoneStore();
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    await store.run('palette.open');
    await store.onPick({ kind: 'command', id: 'view.showViews' });
    expect([store.state.screen, store.state.editor?.leaving ? 'asking' : null]).toEqual(['editor', 'asking']);
  });

  it('[UI-24] the desktop has no stack; a window that becomes a phone’s has one, and back', async () => {
    const { store, turn } = await phoneStore();
    turn(false);
    expect(store.phoneTop.value).toBeNull();
    expect(store.state.phone).toBe(false);
    turn(true);
    expect(store.phoneTop.value).toBe('main');
  });

  it('[UI-121] the state follows the on-screen keyboard as `keyboard.ts` measures it, for a phone’s date picker', async () => {
    let follow: (up: boolean) => void = () => undefined;
    const { store } = await createTestStore({ keyboard: { up: () => false, follow: (l) => void (follow = l) } });
    expect(store.state.keyboardUp).toBe(false);
    follow(true);
    expect(store.state.keyboardUp).toBe(true);
    follow(false);
    expect(store.state.keyboardUp).toBe(false);
  });
});
