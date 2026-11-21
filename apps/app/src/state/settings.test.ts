import { builtinViewId } from '@cinnabar/core';
import { storedRows, writtenElsewhere } from '@cinnabar/core/testing';
import { SCHEMA } from '@cinnabar/storage';
import { describe, expect, it } from 'vitest';
import { createTestStore, selectedKeyOf } from './testing';

describe('Settings (ADR 112)', () => {
  it('[UI-74] [PROP-19] [PROP-11] ↓ in Settings → Properties resolves only once the next property’s panel has loaded', async () => {
    const { store, core, faults } = await createTestStore({ answersLater: true }); // as on Evolu: a move not awaited would end its job first
    await store.run('property.create', { key: 'area', name: 'Area', type: 'text' });
    await store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
    await core.task({ title: 'Survey the north', props: { zone: 'north' } });
    await store.idle();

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
    await store.idle();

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
    expect(store.state.settings.selectedViewId).toBe(ids[0]);

    await store.run('selection.down');
    expect(store.state.settings.selectedViewId).toBe(ids[1]);
    await store.run('selection.up');
    await store.run('selection.up');
    expect(store.state.settings.selectedViewId).toBe(ids[0]);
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
    await store.settings.selectView(errands);
    await store.runControl('view.delete', { view: errands });
    await store.idle();
    expect(order()).not.toContain(errands);
    expect(store.state.settings.selectedViewId).toBe(next);
  });

  it('[VIEW-02] Settings → Views offers Reset, and Restore in Delete’s words, only for a built-in this version knows (R-176)', async () => {
    const { store, core } = await createTestStore();
    const [today] = await storedRows(core, 'view', { id: builtinViewId(core.ctx, 'today') });
    const later = core.storage.idFromString('a later version’s built-in view');
    await writtenElsewhere(core, 'view', later, {
      ...Object.fromEntries(Object.entries(today!).filter(([c]) => c in SCHEMA.view && c !== 'id')),
      name: 'Waiting',
    });
    await store.idle();
    await store.openSettings('views');
    const rows = store.settings.views.value.flatMap((g) => g.views);
    expect(rows.find((v) => v.name === 'Today')).toMatchObject({ builtin: true, known: true });
    expect(rows.find((v) => v.name === 'Waiting')).toMatchObject({ builtin: true, known: false });
  });
});
