import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

async function inboxWith(...titles: string[]) {
  const t = await createTestStore();
  await t.store.run('view.jump.1'); // the Inbox
  const ids: string[] = [];
  for (const title of titles) ids.push(await t.core.task({ title, inbox: true }));
  await t.store.idle();
  return { ...t, ids };
}

describe('loading what the list shows (ADR 112)', () => {
  it('[UI-48] [CMD-33] a selected task completed out of the list: the pane closes, and the row that took its place becomes the selection', async () => {
    const { store, ids, faults } = await inboxWith('Plan trip', 'Book hotel', 'Pack');
    const shown = store.state.outline.map((i) => i.id);
    const middle = shown[1]!;
    store.select(middle, 'replace');
    await store.idle(); // a command's target is pinned when queued (ADR 055)
    await store.run('detail.open');
    expect(store.state.detailOpen).toBe(true);

    await store.run('task.toggleComplete', undefined, store.on([middle]));
    expect(store.state.outline.map((i) => i.id)).toEqual(shown.filter((id) => id !== middle));
    expect(store.state.selection).toEqual([shown[2]]); // the next row
    expect(store.state.detailOpen).toBe(false);
    expect(ids).toContain(middle);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] a row leaving the open view starts the click guard; switching views does not', async () => {
    const { store, ids } = await inboxWith('Plan trip');
    await store.run('view.jump.2');
    expect(store.justShifted()).toBe(false); // the Inbox's rows weren't this view's
    await store.run('view.jump.1');
    await store.run('task.toggleComplete', undefined, store.on(ids));
    expect(store.justShifted()).toBe(true);
  });

  it('[VIEW-02] the open view deleted: the list opens Today, and with Today gone too, the first view left', async () => {
    const { store } = await createTestStore();
    await store.run('view.jump.3'); // below Today, so Today and the first view (the Inbox) differ
    expect(store.view.value?.name).toBe('Upcoming');
    await store.run('view.delete');
    expect(store.view.value?.name).toBe('Today');
    await store.run('view.delete');
    expect(store.view.value?.name).toBe('Inbox');
    expect(store.view.value?.id).toBe(store.state.views[0]?.id);
  });

  it('[PROP-18] the open view needing repair (its property deleted) shows nothing, and the refresh goes on', async () => {
    const { store, core, faults } = await createTestStore();
    await store.run('property.create', { key: 'zone', name: 'Zone', type: 'text' });
    await core.task({ title: 'Survey the north', props: { zone: 'north' } });
    await store.run('view.save', { view: { name: 'North', filter: { field: 'zone', op: 'eq', value: 'north' } } });
    await store.idle();
    const north = store.state.views.find((v) => v.name === 'North')!;
    store.onViewContext(north.id);
    await store.idle();
    expect(store.state.outline).toHaveLength(1);

    await store.run('property.delete', { key: 'zone' });
    expect(store.view.value?.id).toBe(north.id);
    expect(store.state.outline).toEqual([]);
    expect(store.state.counts[north.id]).toBeUndefined(); // a view that needs repair has no count
    expect(faults).toEqual([]);
  });
});
