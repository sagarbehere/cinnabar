import { propertyIdOf, writtenElsewhere } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore, selectedKeyOf } from './testing';

/** Settings → Properties open on a store with Area and Zone, Zone selected. */
async function onZone() {
  const t = await createTestStore();
  await t.store.run('property.create', { key: 'area', name: 'Area', type: 'text' });
  await t.store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
  await t.store.openSettings('properties');
  const zone = await propertyIdOf(t.core, 'zone');
  await t.store.settings.actions.select(zone);
  await t.store.testing.idle();
  return { ...t, zone };
}

describe('Settings → Properties (R-122, ADR 112)', () => {
  it('[PROP-03] the selection is the property’s id: a rename keeps it', async () => {
    const { store, faults, zone } = await onZone();
    expect(selectedKeyOf(store)).toBe('zone');
    await store.settings.actions.rename(zone, 'region');
    await store.testing.idle();
    expect(selectedKeyOf(store)).toBe('region');
    expect(faults).toEqual([]);
  });

  it('[UI-74] [PROP-03] a property deleted on another device gives way to the one that took its place', async () => {
    const { store, core, faults } = await onZone();
    const area = await propertyIdOf(core, 'area');
    await store.settings.actions.select(area);
    await store.testing.idle();
    await writtenElsewhere(core, 'property_def', area, { isDeleted: 1 });
    await store.testing.idle();
    expect(selectedKeyOf(store)).toBe('zone');
    expect(store.state.settings.usage).toMatchObject({ tasks: 0 });
    expect(faults).toEqual([]);
  });

  it('[PROP-19] ADR 206: with no property of your own, the tab opens on the first built-in field, so its panel is never empty', async () => {
    const { store, faults } = await createTestStore();
    await store.openSettings('properties');
    await store.testing.idle();
    expect([store.state.settings.selectedProperty, store.state.settings.selectedBuiltin]).toEqual([null, 'title']);
    expect(faults).toEqual([]);
  });

  it('[PROP-19] [UI-74] ADR 206: ↓ goes from your last property to the built-in fields, which open their own panel; your last one deleted gives way to the first', async () => {
    const { store, core, faults } = await onZone();
    await store.run('selection.down');
    expect([
      store.state.settings.selectedProperty,
      store.state.settings.selectedBuiltin,
      store.state.settings.usage,
    ]).toEqual([null, 'title', null]);
    await store.run('selection.down');
    expect(store.state.settings.selectedBuiltin).toBe('notes');
    await store.settings.actions.selectBuiltin('deadline');
    await store.testing.idle();
    expect(store.state.settings.selectedBuiltin).toBe('deadline');
    await store.run('selection.up');
    expect(store.state.settings.selectedBuiltin).toBe('due_date');
    await store.settings.actions.select(await propertyIdOf(core, 'zone'));
    await store.testing.idle();
    expect([selectedKeyOf(store), store.state.settings.selectedBuiltin]).toEqual(['zone', null]); // one or the other
    await writtenElsewhere(core, 'property_def', await propertyIdOf(core, 'zone'), { isDeleted: 1 });
    await store.testing.idle();
    expect(store.state.settings.selectedBuiltin).toBe('title'); // [UI-74] the next row
    expect(faults).toEqual([]);
  });

  it('[PROP-09] [PROP-11] a type-change question goes once the type has changed', async () => {
    const { store, core, faults, zone } = await onZone();
    await core.task({ title: 'Survey the north', props: { zone: '3' } });
    await store.testing.idle();
    await store.settings.actions.previewType(zone, 'number');
    expect(store.state.settings.preview).not.toBeNull();
    await store.run('property.changeType', { id: zone, type: 'number', convert: true });
    await store.testing.idle();
    expect(store.state.settings.preview).toBeNull(); // the refresh asks again; the type is number now, so nothing is left to ask
    expect(faults).toEqual([]);
  });

  it('[PROP-24] New property twice makes two properties with two keys, each selected in turn', async () => {
    const { store, faults } = await createTestStore();
    await store.openSettings('properties');
    await store.run('property.create', { type: 'text' });
    await store.testing.idle();
    const first = selectedKeyOf(store);
    await store.run('property.create', { type: 'text' });
    await store.testing.idle();
    const second = selectedKeyOf(store);
    expect(first).not.toBeNull();
    expect(second).not.toBe(first);
    expect(store.settings.editableProperties.value.map((p) => p.key)).toEqual(expect.arrayContaining([first, second]));
    expect(faults).toEqual([]);
  });

  it('[DATA-39] [PROP-06] Delete acts on the selected property, though a sync gave its old key to another one first (ADR 125)', async () => {
    const { store, core, faults, zone } = await onZone();
    const area = await propertyIdOf(core, 'area');
    await writtenElsewhere(core, 'property_def', zone, { key: 'zone_old' }); // renamed on another device…
    await writtenElsewhere(core, 'property_def', area, { key: 'zone' }); // …and its old key taken by another property
    await store.run('property.delete', { id: zone }); // what the panel's Delete sends, for the property it shows
    await store.testing.idle();
    expect((await core.schema()).properties.map((p) => p.id)).toEqual([area]);
    expect(faults).toEqual([]);
  });
});
