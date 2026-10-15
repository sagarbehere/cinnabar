import { describe, expect, it } from 'vitest';
import { createTestStore } from './state/testing';

type Store = Awaited<ReturnType<typeof createTestStore>>['store'];

/** The Inbox with "Plan trip" (pinned as a view) and "Call mum", their rows loaded as the list does; views on raw SQL and on title text beside them. */
async function inboxWithPinned() {
  const t = await createTestStore();
  await t.store.run('view.save', { view: { name: 'Raw', filter: { sql: "title LIKE 'P%'" } } });
  await t.store.run('view.save', { view: { name: 'Calls', filter: { field: 'title', op: 'contains', value: 'call' } } });
  await t.store.run('view.jump.1');
  const ids = [await t.core.task({ title: 'Plan trip', inbox: true }), await t.core.task({ title: 'Call mum', inbox: true })];
  await t.store.idle();
  await t.store.run('task.pinAsView', { groupId: null }, t.store.on([ids[0]!]));
  await t.store.run('view.jump.1');
  await t.store.loadRows(ids);
  return { ...t, ids };
}
const targetsByName = (store: Store) => Object.fromEntries(store.state.views.map((v) => [v.name, store.state.drag!.targets[v.id]]));

describe('dragging onto the sidebar (ADR 112)', () => {
  it('[UI-19] [DROP-05] each view says what a drop there would change; one that can’t take tasks, or this task, fades', async () => {
    const { store, ids } = await inboxWithPinned();
    store.startDrag(ids[1]!, 0, 0);
    expect(targetsByName(store)).toMatchObject({
      Inbox: { ok: true, text: 'Already in Inbox: nothing changes.' },
      Today: { ok: true, text: 'do → Sun 27 Sep' },
      Logbook: { ok: true, text: 'status → done' },
      'Plan trip': { ok: true },
      Raw: { ok: false, text: '' }, // [DROP-07] not a drop target
      Calls: { ok: false, text: '' }, // [DROP-07] not a drop target, though this task already matches it
    });
    store.cancelDrag();

    store.startDrag(ids[0]!, 0, 0); // its own view: under itself is no change that makes it match
    expect(targetsByName(store)['Plan trip']).toEqual({ ok: false, text: '' });
  });

  it('[UI-19] [DROP-05] several dragged tasks: the change is for each of them', async () => {
    const { store, ids } = await inboxWithPinned();
    store.select(ids[0]!, 'replace');
    store.select(ids[1]!, 'toggle');
    await store.idle();
    store.startDrag(ids[1]!, 0, 0);
    expect(targetsByName(store).Today).toEqual({ ok: true, text: 'do → Sun 27 Sep (for each of 2 tasks)' });
    expect(targetsByName(store)['Plan trip']).toEqual({ ok: false, text: '' }); // judged on the first dragged in list order: Plan trip, onto its own view
  });

  it('[UI-19] a task whose row isn’t loaded shows no targets', async () => {
    const { store, core } = await inboxWithPinned();
    const unloaded = await core.task({ title: 'Pack', inbox: true });
    await store.idle();
    store.startDrag(unloaded, 0, 0);
    expect(store.state.drag!.targets).toEqual({});
  });
});
