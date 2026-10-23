import { propertyIdOf } from '@cinnabar/core/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore, inboxWith, northView } from './testing';


describe('loading what the list shows (ADR 112)', () => {
  it('[UI-48] [CMD-33] a selected task completed out of the list: the pane closes, and the row that took its place becomes the selection', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book hotel', 'Pack']);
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

  it('[UI-29] a refresh reloads the rows the list shows and the selection, and drops the rows scrolled away (ADR 183)', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book hotel', 'Pack', 'Call mum']);
    const [a, b, c, d] = ids as [string, string, string, string];
    await store.rowsInView([a, b]); // the list's first screen
    await store.rowsInView([c, d]); // scrolled: the first two are cached, out of view
    expect([...store.state.rows.keys()].sort()).toEqual([a, b, c, d].sort());
    store.select(a, 'replace');
    await store.run('task.rename', { title: 'Plan the trip' }, store.on([d])); // a change: the refresh after it
    expect([...store.state.rows.keys()].sort()).toEqual([a, c, d].sort()); // in view, and selected; b dropped
    expect(store.state.rows.get(d)?.title).toBe('Plan the trip'); // reloaded
    await store.rowsInView([b, c]); // scrolled back: loaded again
    expect(store.state.rows.has(b)).toBe(true);
  });

  it('[CMD-33] a row leaving the open view starts the click guard; switching views does not', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('view.jump.2');
    expect(store.testing.justShifted()).toBe(false); // the Inbox's rows weren't this view's
    await store.run('view.jump.1');
    await store.run('task.toggleComplete', undefined, store.on(ids));
    expect(store.testing.justShifted()).toBe(true);
  });

  it('[VIEW-02] the open view deleted: the list opens Today, and with Today gone too, the first view left', async () => {
    const { store } = await createTestStore();
    await store.run('view.jump.3'); // below Today, so Today and the first view (the Inbox) differ
    expect(store.testing.view.value?.name).toBe('Upcoming');
    await store.run('view.delete');
    expect(store.testing.view.value?.name).toBe('Today');
    await store.run('view.delete');
    expect(store.testing.view.value?.name).toBe('Inbox');
    expect(store.testing.view.value?.id).toBe(store.state.views[0]?.id);
  });

  it('[PROP-18] the open view needing repair (its property deleted) shows nothing, and the refresh goes on', async () => {
    const { store, core, faults, north: northId } = await northView({ open: true });
    const north = store.state.views.find((v) => v.id === northId)!;
    expect(store.state.outline).toHaveLength(1);

    await store.run('property.delete', { id: await propertyIdOf(core, 'zone') });
    expect(store.testing.view.value?.id).toBe(north.id);
    expect(store.state.outline).toEqual([]);
    expect(store.state.counts[north.id]).toBeUndefined(); // a view that needs repair has no count
    expect(faults).toEqual([]);
  });
});
