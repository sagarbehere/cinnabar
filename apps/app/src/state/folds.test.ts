// [CMD-55] [DATA-13] ADR 188: Collapse all and Expand all, kept per view on this device.
import { describe, expect, it } from 'vitest';
import { foldOf, isFolded } from '@cinnabar/core';
import { createMemoryLocalState } from '@cinnabar/storage/local-state';
import { inboxWith } from './testing';

/** The Inbox: "Plan trip" > "Pack" > "Buy adapter", and "Call mum"; the rows as the list shows them. */
async function inbox() {
  const localState = createMemoryLocalState();
  const t = await inboxWith(['Call mum'], { localState });
  const trip = await t.core.task({ title: 'Plan trip', inbox: true });
  const pack = await t.core.task({ title: 'Pack', parentId: trip });
  const adapter = await t.core.task({ title: 'Buy adapter', parentId: pack });
  await t.store.idle();
  const shown = async () => {
    await t.store.rowsInView(t.store.state.outline.map((i) => i.id));
    return t.store.listRows.value.flatMap((r) => (r.kind === 'task' ? [t.store.state.rows.get(r.id)?.title] : []));
  };
  return { ...t, localState, trip, pack, adapter, shown };
}

describe('Collapse all and Expand all (ADR 188)', () => {
  it('[CMD-55] Collapse all hides every subtask of the open view, a selected one giving its place to its nearest parent shown; Expand all shows them again', async () => {
    const { store, adapter, trip, shown } = await inbox();
    store.select(adapter, 'replace');
    await store.idle();
    await store.run('view.collapseAll');
    expect(await shown()).toEqual(['Call mum', 'Plan trip']);
    expect(store.state.selection).toEqual([trip]);
    await store.run('view.expandAll');
    expect(await shown()).toEqual(['Call mum', 'Plan trip', 'Pack', 'Buy adapter']);
  });

  it('[CMD-55] [DATA-13] a chevron after Collapse all opens one task, kept as the view’s exception; another view keeps its own', async () => {
    const { store, localState, trip, pack, shown } = await inbox();
    await store.run('view.collapseAll');
    store.select(trip, 'replace');
    await store.idle();
    await store.run('tree.expand');
    expect(await shown()).toEqual(['Call mum', 'Plan trip', 'Pack']); // Pack stays collapsed
    const inboxId = store.state.viewId;
    expect(await localState.get('viewFolds')).toEqual({ [inboxId]: { mode: 'collapsed', except: [trip] } });
    await store.run('view.jump.7'); // All tasks
    expect(isFolded(foldOf(store.state.folds, store.state.viewId), pack)).toBe(false);
  });

  it('[CMD-55] every selected task Collapse all hides gives its place to its nearest parent shown, once; a shown one stays (review F1 of 1e84525)', async () => {
    const { store, ids, trip, pack, adapter } = await inbox();
    store.select(adapter, 'replace');
    store.select(pack, 'toggle');
    store.select(ids[0]!, 'toggle'); // Call mum: top level, stays shown
    await store.idle();
    await store.run('view.collapseAll');
    expect([...store.state.selection].sort()).toEqual([ids[0], trip].sort());
  });

  it('[DATA-13] ADR 188 point 5: opening views reads nothing kept; a repeated Collapse all writes once (review F2, F3 of 1e84525)', async () => {
    const { store, localState } = await inbox();
    const get = localState.get.bind(localState);
    const reads: string[] = [];
    localState.get = (key) => (reads.push(key), get(key));
    for (const n of [2, 4, 7, 1]) await store.run(`view.jump.${n}` as 'view.jump.1');
    expect(reads.filter((k) => k === 'viewFolds' || k === 'collapsed')).toEqual([]);
    let writes = 0;
    localState.onChange(() => (writes += 1));
    await store.run('view.collapseAll');
    await store.run('view.collapseAll');
    expect(writes).toBe(1);
  });

  it('[CMD-55] neither is an undo step', async () => {
    const { store } = await inbox();
    const before = store.state.toast;
    await store.run('view.collapseAll');
    expect(store.state.toast).toBe(before);
  });
});
