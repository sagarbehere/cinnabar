import { builtinViewId, type CommandId } from '@cinnabar/core';
import { storedRows, writtenElsewhere } from '@cinnabar/core/testing';
import { SCHEMA } from '@cinnabar/storage';
import { describe, expect, it } from 'vitest';
import { createTestStore, jumpCommand, selectedKeyOf } from './testing';
import type { AppState } from './app-state';
import { settingsViewsOf } from './view-settings';

describe('Settings (ADR 112)', () => {
  it('[UI-74] [PROP-19] [PROP-11] ↓ in Settings → Properties resolves only once the next property’s panel has loaded', async () => {
    const { store, core, faults } = await createTestStore({ answersLater: true }); // as on Evolu: a move not awaited would end its job first
    await store.run('property.create', { key: 'area', name: 'Area', type: 'text' });
    await store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
    await core.task({ title: 'Survey the north', props: { zone: 'north' } });
    await store.testing.idle();

    await store.openSettings('properties');
    expect(selectedKeyOf(store)).toBe('area'); // a tab opens on its first item
    expect(store.state.settings.usage?.tasks).toBe(0);

    await store.run('selection.down');
    expect(selectedKeyOf(store)).toBe('zone');
    expect(store.state.settings.usage?.tasks).toBe(1); // its usage, loaded before the key's job ended
    expect(faults).toEqual([]);
  });

  it('[UI-74] [UI-65] ↓ in Settings → Tags resolves only once the next tag’s views are loaded', async () => {
    const { store, core, faults } = await createTestStore({ answersLater: true });
    await core.task({ title: 'Call the bank', tags: ['calls', 'errands'] });
    await store.run('view.save', {
      view: { name: 'Errands', filter: { field: 'tags', op: 'contains', value: 'errands' } },
    });
    await store.testing.idle();

    await store.openSettings('tags');
    expect(store.state.settings.selectedTag).toBe('calls');
    expect(store.state.settings.tagViews).toEqual([]);

    await store.run('selection.down');
    expect(store.state.settings.selectedTag).toBe('errands');
    expect(store.state.settings.tagViews).toEqual(['Errands']); // the views that mention it, loaded before the key's job ended
    expect(faults).toEqual([]);
  });

  it('[UI-74] [UI-58] Settings → Views opens on its first view; ↓ and ↑ move one at a time and stop at the ends', async () => {
    const { store } = await createTestStore();
    await store.openSettings('views');
    const ids = store.settings.views.value.flatMap((g) => g.views.map((v) => v.id));
    expect(store.state.settings.selectedViewsItem).toBe(ids[0]);

    await store.run('selection.down');
    expect(store.state.settings.selectedViewsItem).toBe(ids[1]);
    await store.run('selection.up');
    await store.run('selection.up');
    expect(store.state.settings.selectedViewsItem).toBe(ids[0]);
  });

  it('[UI-58] [UI-74] after deleting the selected view, the one the panel shows next is the one the app holds as selected (R-107)', async () => {
    const { store } = await createTestStore();
    for (const name of ['Errands', 'Calls'])
      await store.run('view.save', {
        view: { name, filter: { field: 'tags', op: 'contains', value: name.toLowerCase() } },
      });
    await store.openSettings('views');
    const order = () => store.settings.views.value.flatMap((g) => g.views.map((v) => v.id));
    const errands = store.state.views.find((v) => v.name === 'Errands')!.id;
    const next = order()[order().indexOf(errands) + 1];
    await store.settings.selectViewsItem(errands);
    await store.runControl('view.delete', { view: errands });
    await store.testing.idle();
    expect(order()).not.toContain(errands);
    expect(store.state.settings.selectedViewsItem).toBe(next);
  });

  it('[UI-58] [UI-74] ADR 218: each sidebar group is an item above its views, an empty one too; Saved views is a heading the cursor passes over', async () => {
    const { store } = await createTestStore();
    await store.run('group.create', { name: 'Home' });
    await store.run('group.create', { name: 'Empty' });
    const home = store.state.groups.find((g) => g.name === 'Home')!.id;
    const empty = store.state.groups.find((g) => g.name === 'Empty')!.id;
    await store.run('view.save', { view: { name: 'Loose', filter: { all: [] } } });
    const loose = store.state.views.find((v) => v.name === 'Loose')!.id;
    await store.runControl('view.moveToGroup', { view: loose, args: { group: home } });
    await store.run('view.save', { view: { name: 'Saved', filter: { all: [] } } });
    await store.openSettings('views');
    const yours = store.settings.views.value.filter((g) => !g.builtin);
    expect(yours.map((g) => [g.id, g.name, g.views.map((v) => v.name)])).toEqual([
      [home, 'Home', ['Loose']],
      [empty, 'Empty', []],
      [null, 'Saved views', ['Saved']],
    ]);
    expect(yours[0]!.jumps).toMatch(/8$/); // its view's ⌘ number
    expect(store.state.settings.selectedViewsItem).toBe(home); // the tab opens on its first item, a group
    const saved = store.state.views.find((v) => v.name === 'Saved')!.id;
    const walked = [];
    for (let i = 0; i < 3; i++) {
      await store.run('selection.down');
      walked.push(store.state.settings.selectedViewsItem);
    }
    expect(walked).toEqual([loose, empty, saved]); // past the heading
    expect(store.settings.views.value.find((g) => g.id === empty)?.moves).toEqual({ up: true, down: false });
  });

  it('[UI-58] [CMD-62] R-521: whether Move up and down are offered is the registry’s answer, whatever its reason, not Settings’ own', async () => {
    const { store, core } = await createTestStore();
    for (const name of ['Home', 'Work']) await store.run('group.create', { name });
    const views = (offered: readonly CommandId[]) =>
      settingsViewsOf({
        state: store.state as AppState, // read only here: the list is computed from it
        schema: () => store.schema.value,
        core: core.ctx,
        jumpKey: () => undefined,
        jumpRange: () => undefined,
        commandsOn: () => offered,
      }).value;
    const moves = (offered: readonly CommandId[]) => views(offered).map((g) => [g.name, g.moves]);
    // Home could move down by its place; a registry that refuses it for any reason leaves it unoffered here too
    expect(moves([])).toContainEqual(['Home', { up: false, down: false }]);
    expect(moves(['group.moveDown'])).toContainEqual(['Home', { up: false, down: true }]);
    expect(store.settings.views.value.map((g) => [g.name, g.moves])).toContainEqual([
      'Home',
      { up: false, down: true },
    ]); // the store's own registry
  });

  it('[UI-58] [UI-74] [DATA-67] deleting the selected group selects its first view, now under Saved views; Undo brings both back', async () => {
    const { store } = await createTestStore();
    await store.run('group.create', { name: 'Home' });
    const home = store.state.groups[0]!.id;
    await store.run('view.save', { view: { name: 'Errands', filter: { all: [] } } });
    const errands = store.state.views.find((v) => v.name === 'Errands')!.id;
    await store.runControl('view.moveToGroup', { view: errands, args: { group: home } });
    await store.openSettings('views');
    await store.settings.selectViewsItem(home);
    await store.runControl('group.delete', { group: home });
    await store.testing.idle();
    expect(store.state.groups).toEqual([]);
    expect(store.state.settings.selectedViewsItem).toBe(errands);
    await store.run('edit.undo');
    expect(store.settings.views.value[0]!.views.map((v) => v.id)).toEqual([errands]);
  });

  it('[UI-58] [DATA-44] [CMD-62] the new group field makes a group and selects it; an empty name is refused there; Rename… opens the group’s name field', async () => {
    const { store } = await createTestStore();
    await store.openSettings('views');
    await store.settings.actions.createGroup('  ');
    await store.testing.idle();
    expect(store.state.settings.groupError).toBe('A group needs a name.');
    await store.settings.actions.createGroup('Areas');
    await store.testing.idle();
    const areas = store.state.groups.find((g) => g.name === 'Areas')!.id;
    expect([store.state.settings.selectedViewsItem, store.state.settings.groupError]).toEqual([areas, null]);
    await store.settings.actions.renameGroup(areas, 'Home');
    await store.testing.idle();
    expect(store.state.groups.map((g) => g.name)).toEqual(['Home']);
    await store.run('view.save', { view: { name: 'Errands', filter: { all: [] } } });
    const errands = store.state.views.find((v) => v.name === 'Errands')!.id;
    await store.runControl('view.moveToGroup', { view: errands, args: { group: areas } });
    await store.run(jumpCommand(store.sidebar.value.builtin.length + 1)); // Errands open, the first after the built-in views
    await store.run('group.rename'); // the palette's: on the open view's group
    await store.testing.idle();
    expect([store.state.screen, store.state.settings.section, store.state.settings.selectedViewsItem]).toEqual([
      'settings',
      'views',
      areas,
    ]);
    expect(store.state.settings.groupFocus).toMatchObject({ id: areas });
    await store.run('group.create');
    await store.testing.idle();
    expect(store.state.settings.groupFocus).toMatchObject({ id: null });
  });

  it('[UI-58] [CMD-62] a group made from a view’s group picker leaves the view selected; a name refused is forgotten on another item or a new opening; a field asked for is asked once (review of a4e93b2)', async () => {
    const { store } = await createTestStore();
    await store.run('view.save', { view: { name: 'Errands', filter: { all: [] } } });
    const errands = store.state.views.find((v) => v.name === 'Errands')!.id;
    await store.openSettings('views');
    await store.settings.selectViewsItem(errands);
    await store.runControl('view.moveToGroup', { view: errands }); // its group button: the picker
    await store.onPick({ kind: 'new-group', name: 'Home' });
    await store.testing.idle();
    const home = store.state.groups.find((g) => g.name === 'Home')!.id;
    expect(store.state.views.find((v) => v.id === errands)?.sidebar_group_id).toBe(home);
    expect(store.state.settings.selectedViewsItem).toBe(errands); // the moved item stays selected (ADR 218 decision 4)

    await store.settings.actions.renameGroup(home, ' ');
    await store.testing.idle();
    expect(store.state.settings.groupError).toBe('A group needs a name.');
    await store.settings.selectViewsItem(errands);
    await store.testing.idle();
    expect(store.state.settings.groupError).toBeNull();
    await store.settings.actions.createGroup('');
    await store.testing.idle();
    await store.openSettings('views');
    expect(store.state.settings.groupError).toBeNull();

    await store.run('group.create'); // the palette's: the new group's field, asked for
    await store.testing.idle();
    expect(store.state.settings.groupFocus).toMatchObject({ id: null, n: 1 });
    store.settings.actions.groupFocusTaken();
    expect(store.state.settings.groupFocus.n).toBe(0);
    await store.run('group.create');
    await store.testing.idle();
    await store.openSettings('views'); // opened again, not asked for
    expect(store.state.settings.groupFocus.n).toBe(0);
  });

  it('[UI-58] [CMD-62] ⌥↑ ⌥↓ move the selected item, a group among groups or a view in its group; it stays selected; at an end nothing moves', async () => {
    const { store } = await createTestStore();
    for (const name of ['Home', 'Work']) await store.run('group.create', { name });
    const [home, work] = store.state.groups.map((g) => g.id) as [string, string];
    for (const name of ['Errands', 'Garden']) await store.run('view.save', { view: { name, filter: { all: [] } } });
    const [errands, garden] = ['Errands', 'Garden'].map((n) => store.state.views.find((v) => v.name === n)!.id) as [
      string,
      string,
    ];
    for (const id of [errands, garden]) await store.runControl('view.moveToGroup', { view: id, args: { group: home } });
    await store.openSettings('views');
    const yours = () =>
      store.settings.views.value.filter((g) => g.id !== null).map((g) => [g.name, g.views.map((v) => v.name)]);

    await store.settings.selectViewsItem(work);
    await store.settings.actions.moveItem('up');
    await store.testing.idle();
    expect(yours()).toEqual([
      ['Work', []],
      ['Home', ['Errands', 'Garden']],
    ]);
    expect(store.state.settings.selectedViewsItem).toBe(work);
    await store.settings.actions.moveItem('up'); // the first: nothing, so no step
    await store.testing.idle();
    await store.run('edit.undo'); // the one step there was
    expect(yours()).toEqual([
      ['Home', ['Errands', 'Garden']],
      ['Work', []],
    ]);

    // A click and the key at once: the click's selection is queued, and the key's job reads the item at its turn.
    store.settings.selectViewsItem(garden);
    store.settings.actions.moveItem('up');
    await store.testing.idle();
    expect(yours()).toEqual([
      ['Home', ['Garden', 'Errands']],
      ['Work', []],
    ]);
    expect(store.state.settings.selectedViewsItem).toBe(garden);
    store.settings.actions.moveItem('down');
    await store.testing.idle();
    expect(yours()).toEqual([
      ['Home', ['Errands', 'Garden']],
      ['Work', []],
    ]);
    store.settings.selectViewsItem(home);
    store.settings.actions.moveItem('down');
    await store.testing.idle();
    expect(yours()).toEqual([
      ['Work', []],
      ['Home', ['Errands', 'Garden']],
    ]);
    expect(store.state.settings.selectedViewsItem).toBe(home);
  });

  it('[VIEW-02] Settings → Views offers Reset, and Restore in Delete’s words, only for a built-in this version knows (R-176)', async () => {
    const { store, core } = await createTestStore();
    const [today] = await storedRows(core, 'view', { id: builtinViewId(core.ctx, 'today') });
    const later = core.storage.idFromString('a later version’s built-in view');
    await writtenElsewhere(core, 'view', later, {
      ...Object.fromEntries(Object.entries(today!).filter(([c]) => c in SCHEMA.view && c !== 'id')),
      name: 'Waiting',
    });
    await store.testing.idle();
    await store.openSettings('views');
    const rows = store.settings.views.value.flatMap((g) => g.views);
    expect(rows.find((v) => v.name === 'Today')).toMatchObject({ builtin: true, known: true });
    expect(rows.find((v) => v.name === 'Waiting')).toMatchObject({ builtin: true, known: false });
  });
});
