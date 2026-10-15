import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { describe, expect, it } from 'vitest';
import { createTestStore } from './testing';

async function inboxWith(...titles: string[]) {
  const localState = createMemoryLocalState();
  const t = await createTestStore({ localState });
  await t.store.run('view.jump.1'); // the Inbox
  const ids: string[] = [];
  for (const title of titles) ids.push(await t.core.task({ title, inbox: true }));
  await t.store.idle();
  return { ...t, localState, shown: t.store.state.outline.map((i) => i.id) };
}

describe('the selection (ADR 112)', () => {
  it('[UI-74] [CMD-24] ↓ moves, ⇧↓ extends from where it started, ⌘A takes every task, Esc clears and keeps the cursor', async () => {
    const { store, shown, faults } = await inboxWith('Plan trip', 'Book hotel', 'Pack');
    await store.run('selection.down');
    expect(store.state.selection).toEqual([shown[0]]);
    await store.run('selection.down');
    await store.run('selection.extendDown');
    expect(store.state.selection).toEqual([shown[1], shown[2]]);
    await store.run('selection.extendUp');
    await store.run('selection.extendUp');
    expect(store.state.selection).toEqual([shown[0], shown[1]]); // the range runs from the anchor, the second row

    await store.run('selection.all');
    expect(store.state.selection).toEqual(shown);
    await store.run('detail.close');
    expect(store.state.selection).toEqual([]);
    expect(store.state.activeId).toBe(shown[0]);
    expect(faults).toEqual([]);
  });

  it('[UI-55] a ⌘-click adds or removes one task, a ⇧-click selects the range from the anchor, and with none yet acts as a plain click', async () => {
    const { store, shown } = await inboxWith('Plan trip', 'Book hotel', 'Pack');
    store.select(shown[1]!, 'extend'); // no anchor in a view just opened
    await store.idle();
    expect([store.state.selection, store.state.anchor]).toEqual([[shown[1]], shown[1]]);
    store.select(shown[2]!, 'replace');
    store.select(shown[0]!, 'toggle');
    await store.idle();
    expect(store.state.selection).toEqual([shown[2], shown[0]]);
    store.select(shown[2]!, 'toggle');
    await store.idle();
    expect(store.state.selection).toEqual([shown[0]]);

    store.select(shown[0]!, 'extend'); // a ⌘-click doesn't move the anchor
    await store.idle();
    expect(store.state.selection).toEqual([shown[0], shown[1], shown[2]]);
  });

  it('[UI-50] a right-click inside the selection keeps it and moves only the cursor', async () => {
    const { store, shown } = await inboxWith('Plan trip', 'Book hotel');
    await store.run('selection.all');
    store.onRowContext(shown[1]!);
    await store.idle();
    expect(store.state.selection).toEqual(shown);
    expect(store.state.activeId).toBe(shown[1]);
  });

  it('[UI-51] a double-click opens the pane for one task; with several selected the pane is for them all', async () => {
    const { store, shown } = await inboxWith('Plan trip', 'Book hotel');
    await store.loadRows(shown); // as the list does for the rows it draws
    store.openRow(shown[1]!);
    await store.idle();
    expect(store.state.detailOpen).toBe(true);
    expect(store.detail.value?.task.title).toBe('Book hotel');
    expect(store.bulk.value).toBeNull();

    await store.run('selection.all');
    expect(store.detail.value).toBeNull();
    expect(store.bulk.value?.count).toBe(2);
  });

  it('[UI-59] [UI-17] opening another view starts it with nothing selected, no quick filter and no countdowns, and remembers it on this device', async () => {
    const { store, localState, shown } = await inboxWith('Plan trip', 'Book hotel');
    await store.run('task.markProcessed', undefined, store.on([shown[1]!])); // [UI-46] filed out of the Inbox: it lingers
    expect([...store.state.lingering.keys()]).toEqual([shown[1]]);
    await store.run('selection.down');
    await store.run('view.quickFilter');
    expect(store.state.quick).not.toBeNull();

    store.onViewContext(store.state.views.find((v) => v.name === 'Anytime')!.id);
    await store.idle();
    expect(store.view.value?.name).toBe('Anytime');
    expect([store.state.selection, store.state.activeId, store.state.anchor, store.state.quick]).toEqual([[], null, null, null]);
    expect(store.state.lingering.size).toBe(0);
    expect(await localState.get('lastView')).toBe(store.view.value?.id);
  });

  it('[FILT-14] a task shown in two date groups: selecting it by id takes its first row, or the copy the cursor is on', async () => {
    const { store, core } = await createTestStore();
    const parent = await core.task({ title: 'Trip' });
    await core.task({ title: 'Book train', parentId: parent, do_date: '2026-09-28' });
    await core.task({ title: 'Pack', parentId: parent, do_date: '2026-09-29' });
    await store.run('view.jump.3'); // Upcoming, by do date
    const copies = store.listRows.value.flatMap((r) => (r.kind === 'task' && r.id === parent ? [r.key] : []));
    expect(copies).toHaveLength(2);

    store.select(parent, 'replace');
    await store.idle();
    expect(store.state.activeId).toBe(copies[0]);
    store.select(copies[1]!, 'replace');
    store.select(parent, 'replace');
    await store.idle();
    expect(store.state.activeId).toBe(copies[1]);
    expect(store.state.selection).toEqual([parent]);
  });
});
