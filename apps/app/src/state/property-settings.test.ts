import { propertyIdOf, writtenElsewhere } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

/** Settings → Properties open on a store with Area and Zone, Zone selected. */
async function onZone() {
  const t = await createTestStore();
  await t.store.run('property.create', { key: 'area', name: 'Area', type: 'text' });
  await t.store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
  await t.store.openSettings('properties');
  const zone = await propertyIdOf(t.core, 'zone');
  await t.store.settings.actions.select(zone);
  await t.store.idle();
  return { ...t, zone };
}

describe('Settings → Properties (R-122, ADR 112)', () => {
  it('[PROP-03] the selection is the property’s id: a rename keeps it', async () => {
    const { store, faults, zone } = await onZone();
    expect(store.settings.selectedPropertyKey.value).toBe('zone');
    await store.settings.actions.rename(zone, 'region');
    await store.idle();
    expect(store.settings.selectedPropertyKey.value).toBe('region');
    expect(faults).toEqual([]);
  });

  it('[UI-74] [PROP-03] a property deleted on another device gives way to the one that took its place', async () => {
    const { store, core, faults } = await onZone();
    const zone = store.state.settings.selectedProperty!;
    await writtenElsewhere(core, 'property_def', zone, { isDeleted: 1 });
    await store.idle();
    expect(store.settings.selectedPropertyKey.value).toBe('area');
    expect(store.state.settings.usage).toMatchObject({ tasks: 0 });
    expect(faults).toEqual([]);
  });

  it('[PROP-09] [PROP-11] a type-change question goes once the type has changed', async () => {
    const { store, core, faults, zone } = await onZone();
    await core.task({ title: 'Survey the north', props: { zone: '3' } });
    await store.idle();
    await store.settings.actions.previewType(zone, 'number');
    expect(store.state.settings.preview).not.toBeNull();
    await store.run('property.changeType', { id: zone, type: 'number', convert: true });
    await store.idle();
    expect(store.state.settings.preview).toBeNull(); // the refresh asks again; the type is number now, so nothing is left to ask
    expect(faults).toEqual([]);
  });

  it('[PROP-24] New property twice makes two properties with two keys, each selected in turn', async () => {
    const { store, faults } = await createTestStore();
    await store.openSettings('properties');
    await store.run('property.create', { type: 'text' });
    await store.idle();
    const first = store.settings.selectedPropertyKey.value;
    await store.run('property.create', { type: 'text' });
    await store.idle();
    const second = store.settings.selectedPropertyKey.value;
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
    await store.idle();
    expect((await core.schema()).properties.map((p) => p.id)).toEqual([area]);
    expect(faults).toEqual([]);
  });
});
