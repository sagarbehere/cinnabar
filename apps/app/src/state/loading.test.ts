import { asPropKey } from '@cinnabar/filter';
import { propertyIdOf, writtenElsewhere } from '@cinnabar/core/testing';
import { COMPLETE_LINGER_MS, inputNow } from '@cinnabar/ui/logic';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { watch } from 'vue';
import { createTestStore, inboxWith, northView, tripByPriority, fakeClocks } from './testing';

describe('loading what the list shows (ADR 112)', () => {
  afterEach(() => vi.useRealTimers());

  it('[UI-95] a view opened never draws the last view’s rows while its own are read, nor says it is empty', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack'], { answersLater: true });
    const inbox = store.state.viewId;
    expect(store.listRows.value.flatMap((r) => (r.kind === 'task' ? [r.key] : []))).toEqual(ids);
    // Every state the list passes through, as it changes (synchronously, so none is missed).
    const seen: { view: string; rows: string[]; pending: boolean }[] = [];
    const stop = watch(
      () => [store.state.viewId, store.listRows.value, store.listPending.value] as const,
      ([view, rows, pending]) => {
        seen.push({ view, rows: rows.flatMap((r) => (r.kind === 'task' ? [r.key] : [])), pending });
      },
      { flush: 'sync' },
    );
    await store.run('view.jump.2'); // another built-in view, which shows neither task
    stop();
    const opened = seen.filter((s) => s.view !== inbox);
    expect(opened[0]).toEqual({ view: store.state.viewId, rows: [], pending: true }); // at once: none of the Inbox's, and not "empty" yet
    expect(opened.every((s) => s.rows.length === 0)).toBe(true);
    expect(opened.at(-1)?.pending).toBe(false); // read: now its own list, empty
    expect(faults).toEqual([]);
  });

  it.each([
    ['deleted here', async (t: Awaited<ReturnType<typeof northView>>) => void (await t.store.run('view.delete'))],
    [
      'deleted on another device',
      async (t: Awaited<ReturnType<typeof northView>>) => writtenElsewhere(t.core, 'view', t.north, { isDeleted: 1 }),
    ],
  ])(
    '[UI-95] [UI-48] the open view %s: the view opened after it keeps none of its selection or cursor (review F1 of 93f9fad)',
    async (_, remove) => {
      const t = await northView({ open: true });
      const [task] = t.store.state.outline.map((i) => i.id) as [string];
      t.store.testing.select(task, 'replace');
      await t.store.testing.idle();
      expect([t.store.state.viewId, t.store.state.selection, t.store.state.activeId]).toEqual([t.north, [task], task]);
      await remove(t);
      await t.store.testing.idle();
      expect(t.store.state.viewId).not.toBe(t.north);
      expect(t.store.listRows.value.some((r) => r.kind === 'task' && r.key === task)).toBe(false); // the next view doesn't show it
      expect([t.store.state.selection, t.store.state.activeId]).toEqual([[], null]);
      expect(t.faults).toEqual([]);
    },
  );

  it("[UI-95] with every view deleted, the list isn't left waiting: it is empty, and says so", async () => {
    const { store, faults } = await inboxWith(['Plan trip']);
    while (store.state.views.length) {
      // each deletes the open view, and the next opens
      await store.run('view.delete');
      await store.testing.idle();
    }
    expect([store.state.views, store.listRows.value, store.listPending.value]).toEqual([[], [], false]);
    expect(faults).toEqual([]);
  });

  it('[UI-48] [CMD-33] a selected task completed out of the list: the pane closes, and the row below becomes the selection at once, while it stays; ↑ passes over it', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book hotel', 'Pack']);
    const shown = store.state.outline.map((i) => i.id);
    const middle = shown[1]!;
    store.testing.select(middle, 'replace');
    await store.testing.idle(); // a command's target is pinned when queued (ADR 055)
    await store.run('detail.open');
    expect(store.state.detailOpen).toBe(true);

    await store.run('task.toggleComplete', undefined, store.testing.on([middle]));
    expect(store.state.outline.map((i) => i.id)).toEqual(shown); // it stays, ADR 192
    expect(store.state.selection).toEqual([shown[2]]); // the next row
    expect(store.state.detailOpen).toBe(false);
    expect(store.testing.navigable.value).toEqual([shown[0], shown[2]]);
    expect(ids).toContain(middle);
    expect(faults).toEqual([]);
  });

  it('[UI-29] a refresh reloads the rows the list shows and the selection, and drops the rows scrolled away (ADR 183)', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book hotel', 'Pack', 'Call mum']);
    const [a, b, c, d] = ids as [string, string, string, string];
    await store.rowsInView([a, b]); // the list's first screen
    await store.rowsInView([c, d]); // scrolled: the first two are cached, out of view
    expect([...store.state.rows.keys()].sort()).toEqual([a, b, c, d].sort());
    store.testing.select(a, 'replace');
    await store.run('task.rename', { title: 'Plan the trip' }, store.testing.on([d])); // a change: the refresh after it
    expect([...store.state.rows.keys()].sort()).toEqual([a, c, d].sort()); // in view, and selected; b dropped
    expect(store.state.rows.get(d)?.title).toBe('Plan the trip'); // reloaded
    await store.rowsInView([b, c]); // scrolled back: loaded again
    expect(store.state.rows.has(b)).toBe(true);
  });

  it("[CMD-33] ADR 242: a row leaving the open view starts the click guard, a completed task's when its time ends; switching views does not", async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    await store.run('view.jump.2');
    expect(store.testing.ignored('select', inputNow())).toBe(false); // the Inbox's rows weren't this view's
    await store.run('view.jump.1');
    await store.run('task.toggleComplete', undefined, store.testing.on(ids));
    expect(store.testing.ignored('select', inputNow())).toBe(false); // ADR 192: it stays, so nothing has slid up yet
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle();
    expect(store.testing.ignored('select', inputNow())).toBe(true);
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

  it('[VIEW-18] [PROP-18] ADR 212 decision 17: a view whose grouping alone is gone lists its tasks ungrouped, with a notice and Group by…; nothing written until a choice', async () => {
    const { store, core, faults, trip, notes, pack, book, shown } = await tripByPriority();
    const view = store.testing.view.value!;
    await store.run('property.delete', { id: await propertyIdOf(core, 'priority') });
    expect(store.testing.view.value?.id).toBe(view.id);
    expect(shown()).toEqual([trip, notes, pack, book]); // one row each, in their order: no group, no dimmed copy
    expect(store.listRows.value.filter((r) => r.kind === 'group')).toEqual([]);
    expect(store.viewNotice.value).toEqual({
      message: 'Grouped by priority, which was deleted: shown ungrouped.',
      icon: 'layers',
      actions: ['view.groupBy'],
    });
    // ADR 248 decision 4: its list still shows, so its header counts it; the sidebar shows no count, as it needs repair ([PROP-18])
    expect([store.state.counts[view.id], store.countText.value]).toEqual([{ rest: 4, someday: 0 }, '4 tasks']);
    const entries = [...store.sidebar.value.builtin, ...store.sidebar.value.groups.flatMap((g) => g.views)];
    expect(entries.find((v) => v.id === view.id)?.count).toBeUndefined();
    expect(store.testing.view.value?.group_by).toEqual(view.group_by); // §4 rule 4: nothing written for it

    await store.run('view.groupBy', { group_by: null }); // the person's choice repairs it
    expect(store.testing.view.value?.group_by).toBeNull();
    expect(store.viewNotice.value).toBeNull();
    expect(store.state.counts[view.id]).toEqual({ rest: 4, someday: 0 });
    expect(faults).toEqual([]);
  });

  it('[VIEW-18] [TREE-06] ADR 229 decision 4: each group’s heading and a drop on it that changes nothing name the group alike', async () => {
    const { store, core, p, trip, pack, book } = await tripByPriority();
    const loose = await core.task({ title: 'Loose' });
    await store.testing.idle();
    const own = new Map([
      [p('P1'), pack],
      [p('P2'), book],
      [p('P3'), trip],
      ['', loose],
    ]);
    const headings = store.listRows.value.flatMap((r) => (r.kind === 'group' ? [[r.group, r.title] as const] : []));
    expect(headings.map(([, title]) => title)).toEqual(['P1', 'P2', 'P3', 'No value']);
    for (const [group, title] of headings) {
      await store.run('task.dropOnGroup', { taskIds: [own.get(group)!], group });
      expect(store.state.toast?.message, title).toBe(`Already in ${title}: nothing changed.`);
    }
  });

  it('[PROP-18] a view whose filter needs repair too still shows nothing, and no grouping notice', async () => {
    const { store, core } = await northView({ open: true });
    await store.run('property.create', { key: 'size', name: 'Size', type: 'select', options: [{ label: 'S' }] });
    await store.run('view.groupBy', { group_by: { by: 'field', field: asPropKey('size') } });
    await store.run('property.delete', { id: await propertyIdOf(core, 'size') });
    expect(store.viewNotice.value?.message).toBe('Grouped by size, which was deleted: shown ungrouped.');
    expect(store.state.outline).toHaveLength(1);
    await store.run('property.delete', { id: await propertyIdOf(core, 'zone') });
    expect(store.state.outline).toEqual([]);
    expect(store.viewNotice.value).toBeNull();
  });
});
