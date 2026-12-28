import { builtinViewId, type BelowChoice, type CountChoice } from '@cinnabar/core';
import { propertyIdOf } from '@cinnabar/core/testing';
import { asPropKey } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { inboxWith, northView, type TestStore } from './testing';

type Store = TestStore['store'];

const builtin = (store: Store, name: string) => store.sidebar.value.builtin.find((v) => v.name === name);
const saved = (store: Store) => store.sidebar.value.groups.flatMap((g) => g.views.map((v) => ({ group: g.id, ...v })));

/** The Inbox with two tasks, and "Plan trip" pinned as a view in Saved views (left open). */
async function pinnedTrip() {
  const t = await inboxWith(['Plan trip', 'Call mum']);
  const { ids } = t;
  t.store.testing.select(ids[0]!, 'replace');
  await t.store.testing.idle();
  await t.store.run('task.pinAsView', { groupId: null });
  return { ...t, ids, pinned: t.store.testing.view.value!.id };
}

describe('the sidebar, the header and the notice (ADR 112)', () => {
  it('[UI-04] [VIEW-15] the header: the view’s name, look, the date and its count', async () => {
    const { store } = await inboxWith(['Plan trip', 'Call mum']);
    expect(store.header.value).toMatchObject({
      title: 'Inbox',
      tone: 'acc',
      filled: undefined,
      date: 'Sunday, 27 September',
      count: ['2 tasks'],
    });
    await store.run('view.jump.2');
    expect(store.header.value).toMatchObject({
      title: 'Today',
      tone: 'star',
      filled: true,
      date: 'Sunday, 27 September',
      count: ['0 tasks'],
    });
  });

  it('[UI-96] R-329: the header says which control offers New task: its own with a mouse, the + under a finger but not while selecting, none in the Logbook', async () => {
    const mouse = await inboxWith([]);
    expect(mouse.store.header.value?.newTask).toBe('header');
    const finger = await inboxWith([], { pointer: { finger: () => true, follow: () => undefined } });
    expect(finger.store.header.value?.newTask).toBe('floating');
    await finger.store.run('selection.start');
    expect(finger.store.header.value?.newTask).toBeNull();
    const phone = await inboxWith([], { arrangement: { phone: () => true, follow: () => undefined } }); // the phone's arrangement with a mouse (review F9 of 35edf6e)
    expect(phone.store.header.value?.newTask).toBe('floating');
    await mouse.store.run('view.jump.6');
    expect([mouse.store.header.value?.title, mouse.store.header.value?.newTask]).toEqual(['Logbook', null]);
  });

  it('[UI-62] [UI-60] the sidebar marks the open view, none while the Trash or Help is open, and lights the footer icon of the screen open (R-69)', async () => {
    const { store } = await inboxWith(['Plan trip']);
    const inbox = builtin(store, 'Inbox')!.id;
    expect([store.sidebar.value.activeId, store.sidebar.value.screen]).toEqual([inbox, null]);
    await store.run('trash.open');
    expect([store.sidebar.value.activeId, store.sidebar.value.screen]).toEqual([null, 'trash']);
    await store.run('help.open');
    expect([store.sidebar.value.activeId, store.sidebar.value.screen]).toEqual([null, 'help']);
    await store.openSettings('general');
    expect([store.sidebar.value.activeId, store.sidebar.value.screen]).toEqual([inbox, 'settings']);
  });

  it('[CMD-45] [VIEW-15] [UI-61] the sidebar’s built-in views: counted only where they say so, with their ⌘ keys', async () => {
    const { store } = await pinnedTrip();
    expect(builtin(store, 'Inbox')).toMatchObject({ tone: 'acc', count: 2, keys: '⌘1', repairNote: undefined });
    expect(builtin(store, 'Upcoming')).toMatchObject({ tone: 'red', count: undefined, keys: '⌘3' });
  });

  it("[VIEW-21] ADR 248: a view's *Count in sidebar*, saved in the editor: none, its tasks without Someday, or all it matches", async () => {
    const { store, core } = await pinnedTrip();
    await core.task({ title: 'Learn the cello', someday: true });
    await store.testing.idle();
    const all = builtinViewId(core.ctx, 'all');
    const allCount = () => store.sidebar.value.builtin.find((v) => v.id === all)?.count;
    expect([builtin(store, 'Someday')?.count, allCount()]).toEqual([undefined, undefined]); // off by default
    const choose = async (id: string, c: CountChoice) => {
      await store.testing.openViewEditor(id);
      store.editorSession.value!.setCountChoice(c);
      await store.saveView();
      await store.testing.idle();
    };
    await choose(builtinViewId(core.ctx, 'someday'), 'including');
    expect(builtin(store, 'Someday')).toMatchObject({ count: 1 });
    const { rest, someday } = store.state.counts[all]!;
    expect(someday).toBe(1);
    await choose(all, 'excluding');
    expect(allCount()).toBe(rest);
    await choose(all, 'including');
    expect(allCount()).toBe(rest + someday);
    await choose(builtinViewId(core.ctx, 'inbox'), 'off');
    expect(builtin(store, 'Inbox')).toMatchObject({ count: undefined });
  });

  it("[VIEW-22] [UI-10] a view's *Parent shows*, saved in the editor: the list's parents show their progress, then their open count again", async () => {
    const { store, core, ids } = await inboxWith(['Plan trip']);
    const trip = ids[0]!;
    await core.task({ title: 'Book flights', parentId: trip, status: 'done' });
    await core.task({ title: 'Pack', parentId: trip });
    await store.testing.idle();
    await store.rowsInView([trip]);
    const chip = () => store.rowData.value.get(trip)?.chips.find((c) => c.kind === 'open' || c.kind === 'progress');
    expect(chip()).toMatchObject({ kind: 'open', text: '1' }); // every view's default
    const choose = async (c: BelowChoice) => {
      await store.testing.openViewEditor(builtinViewId(core.ctx, 'inbox'));
      store.editorSession.value!.setBelowChoice(c);
      await store.saveView();
      await store.testing.idle();
    };
    await choose('progress');
    expect(chip()).toMatchObject({ kind: 'progress', text: '1/2', label: '1 of 2 done, at all levels' });
    await choose('open');
    expect(chip()).toMatchObject({ kind: 'open', text: '1' });
  });

  it('[VIEW-05] [VIEW-17] a saved view: its count (a task’s view: its open subtasks, none here) and key, in Saved views or its group; a finished task’s view says so', async () => {
    const { store, pinned, ids } = await pinnedTrip();
    const n = store.sidebar.value.builtin.length + 1;
    expect(saved(store)).toEqual([
      {
        group: null, // Saved views
        id: pinned,
        name: 'Plan trip',
        icon: expect.any(String),
        count: 0,
        repairNote: undefined,
        keys: `⌘${n}`,
      },
    ]);
    expect(store.header.value).toMatchObject({ title: 'Plan trip', tone: undefined });

    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    expect(saved(store)[0]).toMatchObject({ finished: { state: 'done', text: expect.stringContaining('Plan trip') } });

    store.testing.select(ids[1]!, 'replace');
    await store.run('view.jump.1');
    store.testing.select(ids[1]!, 'replace');
    await store.testing.idle();
    await store.run('group.create', { name: 'Errands' });
    await store.run('task.pinAsView', { groupId: store.state.groups.find((g) => g.name === 'Errands')!.id });
    const group = store.sidebar.value.groups.find((g) => g.name === 'Errands')!;
    expect(group.id).toBe(store.state.groups.find((g) => g.name === 'Errands')!.id); // the group's own id (Saved views': null)
    expect(group.views.map((v) => v.name)).toEqual(['Call mum']);
  });

  it('[VIEW-17] the notice above a task’s view: none while the task is open; done, in the Trash or gone, with what can be done', async () => {
    const { store, ids } = await pinnedTrip();
    expect(store.viewNotice.value).toBeNull();

    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    expect(store.viewNotice.value).toEqual({
      message: expect.stringMatching(/Plan trip.*\.$/),
      icon: 'check',
      actions: ['view.unpin', 'view.delete'],
    });
    await store.run('view.unpin');
    expect(store.viewNotice.value?.actions).toEqual(['view.delete']);
    await store.run('view.pin');

    await store.run('task.delete', undefined, store.testing.on([ids[0]!]));
    expect(store.viewNotice.value).toMatchObject({
      icon: 'trash',
      actions: ['view.restoreTask', 'view.unpin', 'view.delete'],
    });
    expect(saved(store)[0]).toMatchObject({ finished: { state: 'trash' } });

    await store.run('help.shortcuts');
    expect(store.viewNotice.value).toBeNull(); // only above the list
    await store.run('detail.close');

    await store.run('trash.open');
    await store.run('trash.empty');
    await store.run('detail.close');
    expect(store.viewNotice.value).toMatchObject({ icon: 'blocked', actions: ['view.delete'] }); // pinned, but gone: only Delete
    expect(store.viewNotice.value?.actions).toHaveLength(1);
  });

  it('[VIEW-17] [VIEW-18] ADR 212 decision 17: a followed task done shows its notice over the grouping gone’s; reopened, the grouping’s', async () => {
    const { store, core, ids } = await pinnedTrip();
    await store.run('property.create', { key: 'size', name: 'Size', type: 'select', options: [{ label: 'S' }] });
    await store.run('view.groupBy', { group_by: { by: 'field', field: asPropKey('size') } });
    await store.run('property.delete', { id: await propertyIdOf(core, 'size') });
    expect(store.viewNotice.value?.actions).toEqual(['view.groupBy']);
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    expect(store.viewNotice.value).toMatchObject({ icon: 'check', actions: ['view.unpin', 'view.delete'] });
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    expect(store.viewNotice.value?.message).toBe('Grouped by size, which was deleted: shown ungrouped.');
  });

  it('[PROP-12] [PROP-18] a view that needs repair: the sidebar says why, it has no count, and the header counts its empty list', async () => {
    const { store, core, north: northId } = await northView({ open: true });
    const north = store.state.views.find((v) => v.id === northId)!;
    expect(store.countText.value).toBe('1 task');
    const summary = store.header.value?.summary;

    await store.run('property.delete', { id: await propertyIdOf(core, 'zone') });
    expect(saved(store).find((v) => v.id === north.id)).toMatchObject({
      count: undefined,
      repairNote: expect.any(String),
    });
    expect(store.countText.value).toBe('0 tasks');
    expect(summary).toBe('zone = north');
    expect(store.header.value?.summary).toMatch(/^Needs repair: /); // the header's pill says what needs repair
  });

  it('[UI-24] [VIEW-04] ADR 193: the header gives the phone, which has no pill, why a view needs repair; a sound view has none', async () => {
    const { store, core } = await northView({ open: true });
    expect(store.header.value?.problem).toBeUndefined();
    await store.run('property.delete', { id: await propertyIdOf(core, 'zone') });
    expect(store.header.value?.problem).toMatch(/^Needs repair: /);
    expect(store.header.value?.problem).toBe(store.header.value?.summary); // the pill's words, from the one function
  });
});
