import { queryTasks } from '@cinnabar/core';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { createTestStore, jumpTo, type TestStore } from './testing';

type Store = TestStore['store'];

/** "Plan trip" with "Pack" under it, collapsed in All tasks; "Call mum" for today; Today open. */
async function branch() {
  const t = await createTestStore();
  await jumpTo(t.store, 'All tasks');
  const trip = await t.core.task({ title: 'Plan trip' });
  const pack = await t.core.task({ title: 'Pack', parentId: trip });
  const call = await t.core.task({ title: 'Call mum', do_date: FIXTURE_TODAY });
  await t.store.testing.idle();
  await t.store.run('view.collapseAll');
  await jumpTo(t.store, 'Today');
  return { ...t, trip, pack, call };
}

/** The palette opened and a task chosen in it, as a person does. */
async function pick(store: Store, id: string) {
  await store.run('palette.open');
  await store.onPick({ kind: 'task', id });
  await store.testing.idle();
}

const drawn = (store: Store, id: string) => store.listRows.value.some((r) => r.kind === 'task' && r.id === id);
const shown = (store: Store) => [store.testing.view.value?.name, store.state.selection, store.state.detailOpen];

describe('a task chosen in the palette (ADR 238)', () => {
  it('[CMD-31] the open view keeps it when its list holds it: selected, its details open', async () => {
    const { store, call } = await branch();
    await pick(store, call);
    expect(shown(store)).toEqual(['Today', [call], true]);
  });

  it('[CMD-31] one the open view doesn’t hold opens in All tasks, its collapsed parent expanded, so its row is drawn', async () => {
    const { store, pack } = await branch();
    await pick(store, pack);
    expect([...shown(store), drawn(store, pack)]).toEqual(['All tasks', [pack], true, true]);
  });

  it('[CMD-31] [UI-55] ADR 239: the list is asked to place it as a jump, each pick a new ask, the same task again included', async () => {
    const { store, call } = await branch();
    await pick(store, call);
    const first = store.state.listJump;
    await pick(store, call);
    expect([first.to, store.state.listJump]).toEqual([call, { to: call, n: first.n + 1 }]);
  });

  it('[UI-103] ADR 239 decision 4: Open its series opens the series as a pick does: in All tasks when the open view (the Logbook) doesn’t hold it, placed as a jump', async () => {
    const { store, core, call } = await branch();
    await store.run('task.setRepeat', { phrase: 'every sun' }, store.testing.on([call]));
    await store.run('task.toggleComplete', undefined, store.testing.on([call]));
    const copy = (await queryTasks(core.ctx, await core.schema())).find((r) => r.repeat_of === call)!;
    await jumpTo(store, 'Logbook');
    await store.rowsInView([copy.id]); // as the list does for the rows it draws
    store.testing.select(copy.id, 'replace'); // as a click selects the done occurrence there
    await store.testing.idle();
    await store.run('task.openSeries');
    await store.testing.idle();
    expect([...shown(store), store.state.listJump.to]).toEqual(['All tasks', [call], true, call]);
  });

  it('[CMD-31] one the open view holds but the quick filter hides opens All tasks, without the quick filter', async () => {
    const { store, call } = await branch(); // Today holds Call mum
    await store.run('view.quickFilter');
    await store.quick.type('Pack'); // a title filter that hides it
    await store.testing.idle();
    expect(store.state.outline.some((i) => i.id === call)).toBe(false);
    await pick(store, call);
    expect([...shown(store), store.state.quick, drawn(store, call)]).toEqual(['All tasks', [call], true, null, true]);
  });

  it('[CMD-31] [UI-48] with All tasks deleted, the open view stays and the task opens alone in the pane', async () => {
    const { store, core, pack } = await branch();
    const all = store.state.views.find((v) => v.name === 'All tasks')!;
    await writtenElsewhere(core, 'view', all.id, { isDeleted: 1 });
    await store.testing.idle();
    await pick(store, pack);
    expect(shown(store)).toEqual(['Today', [pack], true]);
  });
});
