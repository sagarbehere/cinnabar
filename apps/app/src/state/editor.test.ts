import { draftOf } from '@cinnabar/ui/logic';
import { propertyIdOf, writtenElsewhere } from '@cinnabar/core/testing';
import { MATCH_ALL } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { createTestStore, inboxWith, northView } from './testing';

describe('the view editor (ADR 112)', () => {
  it('[UI-20] [UI-21] [DROP-08] Edit view… opens the open view’s draft in place of the pane; the preview and the rule check follow it', async () => {
    const { store, faults } = await inboxWith(['Plan trip', 'Book train']);
    store.testing.select(store.state.outline[0]!.id, 'replace');
    await store.testing.idle(); // a command's target is pinned when queued (ADR 055)
    await store.run('detail.open');
    expect(store.state.detailOpen).toBe(true);
    await store.run('view.edit');
    expect(store.state.detailOpen).toBe(false);
    expect(store.state.screen).toBe('editor');
    expect(store.editorSession.value?.state.draft.name).toBe('Inbox');
    await expect.poll(() => store.state.editor?.preview?.count).toEqual({ rest: 2, someday: 0 });
    expect(store.state.editor?.preview?.rows.map((r) => r.title).sort()).toEqual(['Book train', 'Plan trip']);
    expect(store.state.editor?.check?.problems).toEqual([]);
    expect(faults).toEqual([]);
  });

  it('[UI-21] [VIEW-18] ADR 212’s amendment, point 8: the draft’s grouping draws the preview under the list’s headings, in its order; none once ungrouped (review F1 of 415a7dd)', async () => {
    const { store, core } = await inboxWith([]);
    await store.run('property.create', {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }, { label: 'P2' }],
    });
    const options = (await core.schema()).properties.find((p) => p.key === 'priority')!.options!;
    for (const [title, label] of [
      ['Plan trip', 'P2'],
      ['Book train', undefined],
      ['Pack', 'P1'],
    ] as const) {
      const option = options.find((o) => o.label === label)?.id;
      await core.task({ title, inbox: true, ...(option ? { props: { priority: option } } : {}) });
    }
    await store.testing.idle();
    await store.run('view.edit');
    const lines = () => store.state.editor?.preview?.rows.map((r) => (r.kind === 'heading' ? `# ${r.title}` : r.title));
    await expect.poll(() => store.state.editor?.preview?.count).toEqual({ rest: 3, someday: 0 });
    store.editorSession.value!.setGroup('property:priority');
    await expect.poll(lines).toEqual(['# P1', 'Pack', '# P2', 'Plan trip', '# No value', 'Book train']);
    store.editorSession.value!.setGroup('');
    await expect.poll(() => lines()?.filter((l) => l.startsWith('# '))).toEqual([]);
  });

  it('[UI-21] [SYNC-03] a task added elsewhere while the editor is open reaches its preview', async () => {
    const { store, core } = await inboxWith(['Plan trip']);
    await store.run('view.edit');
    await expect.poll(() => store.state.editor?.preview?.count).toEqual({ rest: 1, someday: 0 });
    await core.task({ title: 'Book train', inbox: true });
    await store.testing.idle(); // the refresh the write posted
    await expect.poll(() => store.state.editor?.preview?.count).toEqual({ rest: 2, someday: 0 });
  });

  it('[UI-73] a preview that fails says so in a toast and shows no rows', async () => {
    const failing = { on: false };
    const { store } = await createTestStore({ failing });
    await store.run('view.edit');
    await expect.poll(() => store.state.editor?.preview).not.toBeNull();
    failing.on = true;
    store.editorSession.value!.setName('Capture'); // a new draft: the preview runs again, and its query fails
    await expect.poll(() => store.state.toast?.message).toBe('Couldn’t finish “Show the preview”.');
    expect(store.state.editor?.preview).toBeNull();
    failing.on = false;
  });

  it('[UI-67] leaving with unsaved changes asks first: Stay keeps the editor, Discard opens the view', async () => {
    const { store } = await inboxWith([]);
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    const today = store.state.views.find((v) => v.name === 'Today')!;
    await store.openFromSidebar(today.id);
    expect(store.state.screen).toBe('editor');
    expect(store.state.editor?.leaving).toBeTypeOf('function');
    store.editorLeave.stay();
    expect(store.state.editor?.leaving).toBeNull();

    await store.openFromSidebar(today.id);
    await store.editorLeave.discard();
    expect([store.state.screen, store.state.editor, store.testing.view.value?.name]).toEqual(['list', null, 'Today']);
  });

  it("[CMD-28] [UI-67] the editor's Esc queued behind ⌘1 closes the question ⌘1 opened, not the editor: the changes stay (R-146 review F1)", async () => {
    const { store } = await inboxWith([]);
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    const jump = store.runKey('Mod+1'); // asks "Discard your changes…?" at its turn
    const esc = store.closeScreen(); // the editor's Esc, pressed before the question had opened
    await Promise.all([jump, esc]);
    await store.testing.idle();
    expect([
      store.state.screen,
      store.state.editor?.leaving ?? null,
      store.editorSession.value?.validDraft.value?.name,
    ]).toEqual(['editor', null, 'Capture']);
  });

  it("[CMD-28] [UI-67] the editor's ⌘Enter queued behind ⌘1 saves nothing: the question ⌘1 opened was what it was typed for (B-30)", async () => {
    const { store } = await inboxWith([]);
    await store.run('view.edit');
    store.editorSession.value!.setName('Capture');
    await Promise.all([store.runKey('Mod+1'), store.saveView()]);
    await store.testing.idle();
    expect([
      store.state.screen,
      store.state.editor?.leaving ? 'asking' : null,
      store.state.views.some((v) => v.name === 'Capture'),
    ]).toEqual(['editor', 'asking', false]);
  });

  it("[VIEW-11] [SYNC-06] a sort repaired elsewhere just before Save isn't written back from the copy the editor read: Save decides at its turn, core repairs from the row (R-147)", async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    const id = store.testing.view.value!.id;
    await writtenElsewhere(core, 'view', id, { sort: JSON.stringify({ kind: 'smart' }) }); // a newer version's sort
    await store.testing.idle();
    await store.testing.openViewEditor(id, { tab: 'text' });
    store.state.editor!.session.setName('Capture');
    const repaired = { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] };
    await writtenElsewhere(core, 'view', id, { sort: JSON.stringify(repaired) }); // another device's repair, its refresh queued
    await store.saveView(); // pressed before that refresh ran
    await store.testing.idle();
    expect(store.state.views.find((v) => v.id === id)).toMatchObject({ name: 'Capture', sort: repaired });
    expect(faults).toEqual([]);
  });

  it('[UI-67] with nothing changed the sidebar opens its view at once', async () => {
    const { store } = await inboxWith([]);
    await store.run('view.edit');
    await store.openFromSidebar(store.state.views.find((v) => v.name === 'Today')!.id);
    expect([store.state.screen, store.testing.view.value?.name]).toEqual(['list', 'Today']);
  });

  it('[UI-58] a view edited from Settings → Views is saved and Settings comes back with it selected', async () => {
    const { store } = await inboxWith([]);
    const inbox = store.testing.view.value!;
    await store.testing.openViewEditor(inbox.id, { returnTo: 'settings' });
    store.editorSession.value!.setName('Capture');
    await store.saveView();
    expect([store.state.screen, store.state.settings.section, store.state.settings.selectedViewsItem]).toEqual([
      'settings',
      'views',
      inbox.id,
    ]);
    expect(store.state.views.find((v) => v.id === inbox.id)?.name).toBe('Capture');
  });

  it('[UI-73] a new view whose save fails keeps the editor open with the reason under its field', async () => {
    const failing = { on: false };
    const { store } = await createTestStore({ failing });
    await store.testing.openViewEditor(null, {
      draft: {
        ...draftOf(undefined, { properties: [] }),
        name: 'Trips',
        filter: { field: 'title', op: 'contains', value: 'trip' },
      },
    });
    failing.on = true;
    await store.saveView();
    failing.on = false;
    expect(store.state.screen).toBe('editor');
    expect(store.state.editor?.error).toEqual(expect.any(String));
  });

  it('[DROP-08] Save stores nothing while the rules you wrote fail, or the view has no name: the button’s rule holds for every way to save', async () => {
    const { store } = await inboxWith([]);
    const views = store.state.views.length;
    const either = { any: ['a', 'b'].map((tag) => ({ field: 'tags', op: 'has_any' as const, value: [tag] })) };
    await store.testing.openViewEditor(null, {
      draft: {
        ...draftOf(undefined, { properties: [] }),
        name: 'A or B',
        filter: either,
        drop_rules: [{ field: 'tags', action: 'add', value: 'c' }],
      },
    });
    expect(store.state.editor?.check?.blocking).toBe(true);
    await store.saveView();
    expect([store.state.screen, store.state.views.length]).toEqual(['editor', views]);
    store.editorSession.value!.setRuleValue(store.editorSession.value!.state.rules[0]!, 'a'); // rules that work
    store.editorSession.value!.setName(' ');
    await store.saveView();
    expect([store.state.screen, store.state.views.length, store.state.editor?.error]).toEqual(['editor', views, null]);
    store.editorSession.value!.setName('A or B');
    await store.saveView();
    expect([store.state.screen, store.state.views.length]).toEqual(['list', views + 1]);
  });

  it('[PROP-18] a view that needs repair opens on its text, whatever tab was asked for', async () => {
    const { store, core, north: northId } = await northView();
    await store.run('property.delete', { id: await propertyIdOf(core, 'zone') });
    const north = store.state.views.find((v) => v.id === northId)!;
    await store.testing.openViewEditor(north.id, { tab: 'builder' });
    expect(store.editorSession.value?.state.tab).toBe('text');
  });

  it('[VIEW-18] [PROP-12] saving a view whose grouping this version can’t read repairs it: the grouping it opened with, none, is stored', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    const id = store.testing.view.value!.id;
    await writtenElsewhere(core, 'view', id, { group_by: JSON.stringify({ by: 'field', field: 'energy' }) }); // a newer version's grouping
    await store.testing.idle();
    await store.testing.openViewEditor(id, { tab: 'text' });
    store.state.editor!.session.setHierarchy('flat'); // any edit, so Save saves
    await store.saveView();
    await store.testing.idle();
    expect(store.state.views.find((v) => v.id === id)?.group_by).toBeNull();
    expect(faults).toEqual([]);
  });

  it('[VIEW-11] saving a view whose sort this version can’t read repairs it: the sort it opened with, manual, is stored (R-72)', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    const id = store.testing.view.value!.id;
    await writtenElsewhere(core, 'view', id, { sort: JSON.stringify({ kind: 'smart' }) }); // a newer version's sort
    await store.testing.idle();
    await store.testing.openViewEditor(id, { tab: 'text' });
    expect(store.state.editor!.session.state.draft.sort).toEqual({ kind: 'manual' });
    store.state.editor!.session.setHierarchy('flat');
    await store.saveView();
    await store.testing.idle();
    expect(store.state.views.find((v) => v.id === id)?.sort).toEqual({ kind: 'manual' });
    expect(faults).toEqual([]);
  });

  it('[UI-21] [SYNC-06] a sort that reads, stored in another spelling, isn’t sent by a Save that didn’t touch it: a sort changed elsewhere meanwhile stays (R-72 review F2)', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    const id = store.testing.view.value!.id;
    await writtenElsewhere(core, 'view', id, {
      sort: JSON.stringify({ kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }], subtasks: true }),
    });
    await store.testing.idle();
    await store.testing.openViewEditor(id, { tab: 'text' });
    const elsewhere = { kind: 'fields', fields: [{ field: 'due_date', dir: 'desc' }] };
    await writtenElsewhere(core, 'view', id, { sort: JSON.stringify(elsewhere) }); // arrives while the editor is open
    await store.testing.idle();
    store.state.editor!.session.setHierarchy('flat');
    await store.saveView();
    await store.testing.idle();
    expect(store.state.views.find((v) => v.id === id)?.sort).toEqual(elsewhere);
    expect(faults).toEqual([]);
  });

  it('[PROP-12] saving a view whose filter isn’t JSON repairs it: the filter as typed is written, and the view no longer needs repair (ADR 124 decision 6)', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    const id = store.testing.view.value!.id;
    await writtenElsewhere(core, 'view', id, { filter: '{', sort: 'by hand' });
    await store.testing.idle();
    await store.testing.openViewEditor(id, { tab: 'text' });
    store.state.editor!.session.setText('open');
    await store.saveView();
    await store.testing.idle();
    const saved = store.state.views.find((v) => v.id === id)!;
    expect(saved.unreadable).toBeUndefined(); // both columns written again, as read or as typed
    expect(saved.sort).toEqual({ kind: 'manual' });
    expect(saved.filter).not.toEqual(MATCH_ALL); // the typed `open`, not the default it read as
    expect(faults).toEqual([]);
  });

  it('[UI-21] [SYNC-06] Save of an existing view sends what this editor changed: a name changed on another device meanwhile stays (ADR 126)', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('view.jump.1');
    const id = store.testing.view.value!.id;
    await store.testing.openViewEditor(id);
    await writtenElsewhere(core, 'view', id, { name: 'Renamed elsewhere' }); // arrives while the editor is open
    await store.testing.idle();
    store.state.editor!.session.setHierarchy('flat');
    await store.saveView();
    await store.testing.idle();
    expect(store.state.views.find((v) => v.id === id)).toMatchObject({
      name: 'Renamed elsewhere',
      hierarchy_mode: 'flat',
    });
    expect(faults).toEqual([]);
  });

  it('[UI-57] [UI-67] a right-click on a sidebar view with unsaved changes in the editor asks first and keeps the editor; in Settings it closes Settings (Q50, ADR 127)', async () => {
    const { store, faults } = await createTestStore();
    await store.run('view.jump.1');
    const [first, second] = store.state.views;
    await store.testing.openViewEditor(first!.id);
    store.state.editor!.session.setHierarchy('flat'); // a change not saved
    await store.onViewContext(second!.id);
    expect(store.state.screen).toBe('editor');
    expect(store.state.editor?.leaving).toBeTruthy(); // the question, as for a click
    expect(store.viewMenu.value).toEqual([]); // no menu for the view behind the question (OQ-23)
    await store.closeScreen();
    await store.openSettings('general');
    await store.onViewContext(second!.id);
    await store.testing.idle();
    expect([store.state.screen, store.state.viewId]).toEqual(['list', second!.id]);
    await store.openHelp();
    await store.onViewContext(second!.id); // the open view, right-clicked over Help: Help closes
    await store.testing.idle();
    expect([store.state.screen, store.state.viewId]).toEqual(['list', second!.id]);
    expect(faults).toEqual([]);
  });
});
