// [CMD-61] ADR 204 decisions 21–25: the hold after completing a repeating task, through the store, as the list draws it.
import { readTask, repeatStored, testClock, writtenElsewhere } from '@cinnabar/core/testing';
import { addDays, parseFilter } from '@cinnabar/filter';
import { COMPLETE_LINGER_MS } from '@cinnabar/ui/logic';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestStore, type TestStore } from './testing';

type Store = TestStore['store'];
const shown = (store: Store) => store.state.outline.map((i) => i.id);
const kinds = (store: Store) => [...store.state.lingering].map(([id, l]) => [id, l.kind]);

/**
 * Today with these tasks, do today, the first `repeating` of them repeating daily from it; their rows loaded as the list
 * does. Its clock moves a second a write (`testClock`), so another device's write has an `updated_at` of its own.
 */
async function todayWith(titles: readonly string[], repeating: number) {
  const t = await createTestStore({ clock: testClock() });
  await t.store.run('view.jump.2'); // Today
  const ids: string[] = [];
  for (const title of titles) ids.push(await t.core.task({ title, do_date: t.store.state.today }));
  for (const id of ids.slice(0, repeating)) await repeatStored(t.core, id, 'FREQ=DAILY');
  await t.store.testing.idle();
  await t.store.rowsInView(ids);
  return { ...t, ids };
}

describe('[CMD-61] a repeating task completed is held', () => {
  afterEach(() => vi.useRealTimers());

  it('[CMD-61] drawn as it was, where it was, with the subtask completed with it checked; neither selectable; both go after a completion’s time', async () => {
    const { store, core, ids } = await todayWith(['Weekly review', 'Call mum'], 1);
    const [review, mum] = ids as [string, string];
    const inbox = await core.task({ title: 'Clear the inbox', parentId: review, do_date: store.state.today });
    await store.testing.idle();
    await store.rowsInView([review, inbox, mum]);
    expect(shown(store)).toEqual([review, inbox, mum]);
    store.testing.select(review, 'replace');
    await store.testing.idle();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.run('task.toggleComplete', { subtasks: 'all' }, store.testing.on([review]));
    await store.testing.idle();
    expect(kinds(store)).toEqual([[review, 'series']]);
    expect(shown(store)).toEqual([review, inbox, mum]); // where they were, though both moved to tomorrow
    expect([review, inbox].map((id) => store.rowData.value.get(id)?.status)).toEqual(['done', 'done']); // as drawn, checked
    expect((await readTask(core, review)).do_date).toBe(addDays(store.state.today, 1)); // the task itself moved on
    expect([...store.heldIds.value].sort()).toEqual([review, inbox].sort());
    expect(store.state.selection).toEqual([mum]); // [UI-48] moved on at once, past the held subtask

    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle();
    expect(shown(store)).toEqual([mum]);
  });

  it('[CMD-61] ADR 242’s amendment: a held row is in the run: a tick a second later keeps it until 2 seconds after that tick, then both go at once', async () => {
    const { store, ids } = await todayWith(['Weekly review', 'Call mum', 'Pay rent'], 1);
    const [review, mum, rent] = ids as [string, string, string];
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.run('task.toggleComplete', undefined, store.testing.on([review]));
    await store.testing.idle();
    vi.advanceTimersByTime(COMPLETE_LINGER_MS / 2);
    await store.run('task.toggleComplete', undefined, store.testing.on([mum]));
    await store.testing.idle();
    expect(kinds(store)).toEqual([
      [review, 'series'],
      [mum, 'completion'],
    ]);
    vi.advanceTimersByTime(COMPLETE_LINGER_MS - 1);
    await store.testing.idle();
    expect(shown(store)).toEqual([review, mum, rent]); // the held row past its own 2 seconds, still drawn
    vi.advanceTimersByTime(1);
    await store.testing.idle();
    expect(shown(store)).toEqual([rent]);
  });

  it('[CMD-61] two completed in one step hold together; the step’s own refresh doesn’t end them, another device’s change to one ends both', async () => {
    const { store, core, ids } = await todayWith(['Water plants', 'Feed the cat'], 2);
    await store.run('task.toggleComplete', undefined, store.testing.on(ids));
    await store.testing.idle(); // the step's own refresh: its rows' `updated_at` as the step left them
    expect(kinds(store)).toEqual(ids.map((id) => [id, 'series']));
    await writtenElsewhere(core, 'task', ids[0]!, { notes: 'from the phone' });
    await store.testing.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([]); // drawn as they are now: tomorrow, out of Today
  });

  it('[CMD-61] D161: this device’s own later change to a held row ends the hold too, drawing the row as it is now (R-471)', async () => {
    const { store, ids } = await todayWith(['Water plants', 'Feed the cat'], 2);
    await store.run('task.toggleComplete', undefined, store.testing.on(ids));
    await store.testing.idle();
    expect(kinds(store)).toEqual(ids.map((id) => [id, 'series']));
    await store.run('task.setDoDate', { date: store.state.today }, store.testing.on([ids[1]!])); // back to today, by a command (the palette on a pinned target)
    await store.testing.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([ids[1]]); // as it is now: today again
  });

  it('[CMD-61] a task whose countdown runs, completed, is held instead; Undo completion takes the step back and ends the hold', async () => {
    const { store, core, ids } = await todayWith(['Water plants', 'Call mum'], 1);
    const [water] = ids as [string, string];
    await store.run('task.setDoDate', { date: addDays(store.state.today, 1) }, store.testing.on([water])); // out of Today: a countdown
    expect(kinds(store)).toEqual([[water, 'countdown']]);
    await store.run('task.toggleComplete', undefined, store.testing.on([water]));
    expect(kinds(store)).toEqual([[water, 'series']]);
    await store.run('task.undoCompletion', undefined, store.testing.on([water])); // its checkbox
    await store.testing.idle();
    expect(kinds(store).map(([, kind]) => kind)).not.toContain('series');
    expect((await readTask(core, water)).do_date).toBe(addDays(store.state.today, 1)); // as it was before the completion
  });

  it('[CMD-61] [DATA-57] not where its done copy shows: the copy is the checked row, and the task moves at once', async () => {
    const { store, ids } = await todayWith(['Water plants'], 1);
    const [water] = ids as [string];
    await store.run('view.jump.7'); // All tasks, which lists done tasks
    await store.rowsInView([water]);
    await store.run('task.toggleComplete', undefined, store.testing.on([water]));
    await store.testing.idle();
    expect(store.state.lingering.size).toBe(0); // nothing held, nothing lingering
    expect(store.heldIds.value.size).toBe(0);
    await store.rowsInView(shown(store)); // the copy's row too, as the list asks for it
    const copy = shown(store).find((id) => id !== water);
    expect(copy && store.rowData.value.get(copy)?.status).toBe('done');
    expect(store.rowData.value.get(water)?.status).toBe('open'); // at its next date
  });

  it('[CMD-61] [UI-18] nothing drops beside a held row, nor into it', async () => {
    const { store, ids } = await todayWith(['Water plants', 'Call mum'], 1);
    const [, mum] = ids as [string, string];
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    store.startDrag(mum, 0, 0);
    await store.testing.idle();
    store.dragOver(20, 0, { gap: 1, hovered: 0, indent: 20 }); // one level in, below the held row: into it
    expect(store.state.drag?.over).toBeNull();
    store.dragOver(0, 0, { gap: 0, hovered: 0, indent: 20 }); // above it, beside it
    expect(store.state.drag?.over).toBeNull();
  });

  it('[CMD-61] [TREE-06] review F1 of d32a9c0: in a grouped view sorted by a field, a held row in another group takes no value-only drop', async () => {
    const { store, core, ids } = await todayWith(['Water plants', 'Call mum'], 1);
    const [water, mum] = ids as [string, string];
    await store.run('property.create', {
      key: 'priority',
      name: 'Priority',
      type: 'select',
      options: [{ label: 'P1' }, { label: 'P2' }],
    });
    const priority = (await core.schema()).properties.find((p) => p.key === 'priority')!;
    const [p1, p2] = priority.options!.map((o) => o.id) as [string, string];
    await store.run('task.setProperty', { id: priority.id, value: p1 }, store.testing.on([water]));
    await store.run('task.setProperty', { id: priority.id, value: p2 }, store.testing.on([mum]));
    const open = parseFilter('open', (await core.schema()).filter); // so a completion leaves, and is held
    if (!open.ok) throw new Error(open.error.message);
    await store.run('view.save', {
      view: {
        name: 'By priority',
        filter: open.filter,
        group_by: { by: 'field', field: priority.key },
        sort: { kind: 'fields', fields: [{ field: 'title', dir: 'asc' }] },
      },
    });
    await store.openFromSidebar(store.state.views.find((v) => v.name === 'By priority')!.id);
    await store.testing.idle();
    await store.rowsInView(ids);
    await store.run('task.toggleComplete', undefined, store.testing.on([water]));
    await store.testing.idle();
    store.startDrag(mum, 0, 0);
    await store.testing.idle();
    const waterAt = store.listRows.value.findIndex((r) => r.kind === 'task' && r.id === water);
    expect(kinds(store)).toEqual([[water, 'series']]); // held, still drawn
    expect(waterAt).toBeGreaterThan(-1);
    store.dragOver(0, 0, { gap: waterAt, hovered: waterAt, indent: 20 });
    expect(store.state.drag?.over).toBeNull();
  });
});
