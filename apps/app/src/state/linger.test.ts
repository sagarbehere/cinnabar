import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays, type Status } from '@cinnabar/filter';
import { COMPLETE_LINGER_MS, LINGER_MS } from '@cinnabar/ui/logic';
import type { Linger } from './app-state';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { lingerTimers, statusChanged } from './linger';
import { createTestStore, inboxWith, type TestStore } from './testing';

const linger = (status: Status = 'open'): Linger => ({
  kind: 'countdown',
  destination: 'Upcoming',
  startedAt: null,
  status,
});
const fiveSeconds = () => 5000;
/** [CMD-33] A task staying its 2 seconds, completed. */
const staying = (): Linger => ({ kind: 'completion', status: 'done', startedAt: null });
/** A countdown's time, or a completion's. */
const byKind = (l: Linger) => (l.kind === 'countdown' ? 5000 : COMPLETE_LINGER_MS);

describe('lingering tasks', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[CMD-33] a task completed or reopened while its countdown runs is picked out; one gone, or unchanged, is not', () => {
    const lingering = new Map([
      ['a', linger('open')],
      ['b', linger('done')],
      ['c', linger('open')],
      ['d', linger('open')],
    ]);
    const now = new Map<string, Status>([
      ['a', 'done'],
      ['b', 'open'],
      ['c', 'open'],
    ]); // d is gone
    expect(statusChanged(lingering, now)).toEqual(['a', 'b']);
  });

  it('[UI-17] a countdown ends after its time, once, and the task stops lingering', () => {
    const lingering = new Map([['a', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired });
    t.sync(() => false);
    t.sync(() => false); // syncing again doesn't start a second timer
    vi.advanceTimersByTime(4999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledWith([expect.objectContaining({ destination: 'Upcoming' })]);
    expect(lingering.size).toBe(0);
  });

  it('[UI-17] editing pauses a countdown, and it restarts from full', () => {
    const lingering = new Map([['a', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired });
    t.sync(() => false);
    vi.advanceTimersByTime(4000);
    t.sync(() => true);
    expect(lingering.get('a')?.startedAt).toBeNull();
    vi.advanceTimersByTime(10_000);
    expect(expired).not.toHaveBeenCalled();
    t.sync(() => false);
    vi.advanceTimersByTime(4999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('[UI-17] stopping ends a countdown without expiring it; stopAll ends every one', () => {
    const lingering = new Map([
      ['a', linger()],
      ['b', linger()],
      ['c', linger()],
    ]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired });
    t.sync(() => false);
    t.stop('a');
    expect([...lingering.keys()]).toEqual(['b', 'c']);
    t.stopAll();
    vi.advanceTimersByTime(10_000);
    expect(lingering.size).toBe(0);
    expect(expired).not.toHaveBeenCalled();
  });
});

describe('a run of ticks leaves together (ADR 242’s amendment, decision 1)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());
  const setup = (entries: [string, Linger][]) => {
    const lingering = new Map(entries);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: byKind, now: () => Date.now(), expired });
    return { lingering, expired, t };
  };

  it('[CMD-33] a task that starts its 2 seconds starts them again for every task still staying; they leave together, once', () => {
    const { lingering, expired, t } = setup([['a', staying()]]);
    t.sync(() => false);
    vi.advanceTimersByTime(1000);
    lingering.set('b', staying()); // a tick a second later
    t.sync(() => false);
    vi.advanceTimersByTime(1000);
    lingering.set('c', staying());
    t.sync(() => false);
    vi.advanceTimersByTime(COMPLETE_LINGER_MS - 1);
    expect(expired).not.toHaveBeenCalled(); // "a" is 4 s in, still staying
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect((expired.mock.calls[0]![0] as Linger[]).length).toBe(3);
    expect(lingering.size).toBe(0);
  });

  it('[CMD-33] syncing with nobody new (a selection moved, an undo that leaves the others) restarts nothing', () => {
    const { lingering, expired, t } = setup([
      ['a', staying()],
      ['b', staying()],
    ]);
    t.sync(() => false);
    vi.advanceTimersByTime(1500);
    t.stop('a'); // undone: back, and staying as a match
    t.sync(() => false);
    vi.advanceTimersByTime(COMPLETE_LINGER_MS - 1500);
    expect(expired).toHaveBeenCalledTimes(1);
    expect([...lingering.keys()]).toEqual([]);
  });

  it('[CMD-33] the last of the run stopped leaves nothing to expire', () => {
    const { expired, t } = setup([['a', staying()]]);
    t.sync(() => false);
    t.stop('a');
    vi.advanceTimersByTime(10_000);
    expect(expired).not.toHaveBeenCalled();
  });

  it('[CMD-33] [UI-17] the run pauses while any of its tasks is being edited, and starts again from full after', () => {
    const { expired, t } = setup([
      ['a', staying()],
      ['b', staying()],
    ]);
    t.sync(() => false);
    vi.advanceTimersByTime(1500);
    t.sync((id) => id === 'b');
    vi.advanceTimersByTime(10_000);
    expect(expired).not.toHaveBeenCalled();
    t.sync(() => false);
    vi.advanceTimersByTime(COMPLETE_LINGER_MS - 1);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('[CMD-33] [UI-17] a countdown keeps its own 5 seconds: a tick neither restarts it nor waits for it (the owner)', () => {
    const { lingering, expired, t } = setup([['x', linger()]]);
    t.sync(() => false);
    vi.advanceTimersByTime(4000);
    lingering.set('a', staying());
    t.sync(() => false);
    vi.advanceTimersByTime(1000);
    expect(expired).toHaveBeenCalledTimes(1); // the countdown, on its own
    expect(expired).toHaveBeenLastCalledWith([expect.objectContaining({ kind: 'countdown' })]);
    vi.advanceTimersByTime(COMPLETE_LINGER_MS - 1000);
    expect(expired).toHaveBeenCalledTimes(2);
    expect(expired).toHaveBeenLastCalledWith([expect.objectContaining({ kind: 'completion' })]);
  });
});

describe('tasks that stop matching the open view (ADR 112)', () => {
  afterEach(() => vi.useRealTimers());

  const shown = (store: TestStore['store']) => store.state.outline.map((i) => i.id);
  /** The rows drawn 1 ms before `ms` from now, and those drawn at `ms`. */
  async function shownAround(store: TestStore['store'], ms: number) {
    vi.advanceTimersByTime(ms - 1);
    await store.testing.idle();
    const before = shown(store);
    vi.advanceTimersByTime(1);
    await store.testing.idle();
    return [before, shown(store)];
  }

  it('[UI-46] [UI-17] a task edited out of the view stays, marked with where it went, until its countdown ends', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.run('task.markProcessed', undefined, store.testing.on(ids)); // filed out of the Inbox
    expect(store.state.lingering.get(ids[0]!)).toMatchObject({
      destination: 'Anytime',
      announced: true,
      status: 'open',
    });
    expect(shown(store)).toEqual(ids);
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull()); // the countdown runs

    vi.advanceTimersByTime(LINGER_MS);
    await store.testing.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([]);
    expect(faults).toEqual([]);
  });

  it('[UI-17] the countdown pauses while the task is selected with a picker open, and starts again from full', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.markProcessed', undefined, store.testing.on(ids));
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    await store.run('task.setDoDate'); // the date picker, for the selected task
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).toBeNull());
    store.closePicker();
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull());
  });

  it('[UI-17] [UI-102] the countdown pauses while the repeat builder is open in the picker’s place (review F4 of 11bf749)', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.markProcessed', undefined, store.testing.on(ids));
    store.testing.select(ids[0]!, 'replace');
    await store.testing.idle();
    await store.run('task.setRepeat');
    await store.onPick({ kind: 'custom-repeat', phrase: '' }); // the picker closes, the builder opens
    expect(store.state.picker).toBeNull();
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).toBeNull());
    store.repeatBuilder.back();
    store.closePicker();
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull());
  });

  it("[CMD-33] [UI-17] a lingering task completed gives its countdown up for a completion's; matching again after an undo, it stops lingering", async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book train']);
    await store.run('task.markProcessed', undefined, store.testing.on(ids));
    expect([...store.state.lingering.keys()]).toEqual(ids);
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    expect(store.state.lingering.get(ids[0]!)).toMatchObject({ kind: 'completion', status: 'done' });
    expect(store.state.lingering.get(ids[1]!)).toMatchObject({ kind: 'countdown', status: 'open' }); // untouched
    expect(shown(store)).toEqual(ids);

    await store.run('edit.undo'); // the completion
    await store.run('edit.undo'); // the filing: both match the Inbox again
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store).sort()).toEqual([...ids].sort());
  });

  it('[CMD-33] ADR 192: tasks completed out of the view stay, as they are now, without a destination, then leave together after COMPLETE_LINGER_MS', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const [a, b, c] = ids as [string, string, string];
    await store.rowsInView(ids); // the list draws them
    await store.run('task.toggleComplete', undefined, store.testing.on([a, b]));
    expect(store.state.toast?.message).toBe('Completed 2 tasks'); // at once
    for (const id of [a, b])
      expect(store.state.lingering.get(id)).toEqual({
        kind: 'completion',
        status: 'done',
        startedAt: expect.any(Number) as number,
        place: { sort: expect.any(Array) as unknown[] }, // the Inbox's creation time, which keeps it in place
      });
    expect(shown(store)).toEqual(ids);
    expect(store.state.count).toBe(1); // only Pack counts
    await store.testing.idle();
    expect(store.state.rows.get(a)?.status).toBe('done'); // drawn ticked

    expect(await shownAround(store, COMPLETE_LINGER_MS)).toEqual([ids, [c]]);
    expect(store.state.toast?.message).toBe('Completed 2 tasks'); // leaving adds no toast
    expect(faults).toEqual([]);
  });

  it('[CMD-33] ADR 242’s amendment: ticks in a quick run stay until 2 seconds after the last, then leave in one move', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const [a, b, c] = ids as [string, string, string];
    await store.rowsInView(ids);
    await store.run('task.toggleComplete', undefined, store.testing.on([a]));
    await store.testing.idle();
    vi.advanceTimersByTime(COMPLETE_LINGER_MS / 2);
    await store.run('task.toggleComplete', undefined, store.testing.on([b])); // a tick a second later
    await store.testing.idle();
    // "Plan trip" 3 s in and still drawn: nothing has moved; then both at once
    expect(await shownAround(store, COMPLETE_LINGER_MS)).toEqual([ids, [c]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] [UI-17] a test’s `?linger=` sets a completion’s stay, longer or shorter than COMPLETE_LINGER_MS, as it sets a countdown (R-311)', async () => {
    for (const lingerMs of [COMPLETE_LINGER_MS * 3, COMPLETE_LINGER_MS / 2]) {
      const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack'], { timings: { lingerMs } });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const [a, b] = ids as [string, string];
      await store.rowsInView(ids);
      await store.run('task.toggleComplete', undefined, store.testing.on([a]));
      await store.testing.idle();
      vi.advanceTimersByTime(lingerMs - 1);
      await store.testing.idle();
      expect(shown(store)).toEqual(ids); // still there, past COMPLETE_LINGER_MS when the test's stay is longer
      vi.advanceTimersByTime(1);
      await store.testing.idle();
      expect(shown(store)).toEqual([b]);
      expect(faults).toEqual([]);
      vi.useRealTimers();
    }
  });

  it('[CMD-33] a task with open subtasks lingers only once completed, with the subtasks completed too', async () => {
    const { store, core } = await createTestStore();
    await store.run('view.jump.1');
    const parent = await core.task({ title: 'Plan trip', inbox: true });
    const child = await core.task({ title: 'Book train', parentId: parent });
    await store.testing.idle();
    await store.run('task.toggleComplete', undefined, store.testing.on([parent]));
    expect(store.state.lingering.size).toBe(0); // [TREE-11] it asks first
    await store.answerAsk('all');
    await store.testing.idle();
    expect([...store.state.lingering].map(([id, l]) => [id, l.kind]).sort()).toEqual(
      [
        [parent, 'completion'],
        [child, 'completion'],
      ].sort(),
    );
  });

  it('[CMD-33] a parent the view shows only for its matching subtasks, completed with them, stays with them too', async () => {
    const { store, core } = await createTestStore();
    const parent = await core.task({ title: 'Finances', inbox: false });
    const child = await core.task({ title: 'Pay property tax', parentId: parent, do_date: store.state.today });
    await store.run('view.jump.2'); // Today: the parent is drawn for its subtask
    expect(store.state.outline.map((i) => [i.id, i.matched])).toEqual([
      [parent, false],
      [child, true],
    ]);
    await store.run('task.toggleComplete', { subtasks: 'all' }, store.testing.on([parent]));
    expect([...store.state.lingering].map(([id, l]) => [id, l.kind, l.status]).sort()).toEqual(
      [
        [parent, 'completion', 'done'],
        [child, 'completion', 'done'],
      ].sort(),
    );
    expect(shown(store)).toEqual([parent, child]);
  });

  it('[CMD-33] a task reopened in the Logbook stays, open, then leaves; a click on its checkbox again keeps it', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    const [id] = ids as [string];
    await store.run('task.toggleComplete', undefined, store.testing.on([id]));
    await store.run('view.jump.6'); // the Logbook: leaving the Inbox ended its linger
    expect([store.state.lingering.size, shown(store)]).toEqual([0, [id]]);
    await store.run('task.toggleComplete', undefined, store.testing.on([id]));
    expect(store.state.lingering.get(id)).toMatchObject({ kind: 'completion', status: 'open' });
    await store.run('task.toggleComplete', undefined, store.testing.on([id])); // completed again: it matches, and stays
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([id]);
  });

  it('[CMD-33] a task reopened in the Logbook stays where it was drawn, though it has no completion time now', async () => {
    const { store, ids } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    for (const id of ids) await store.run('task.toggleComplete', undefined, store.testing.on([id]));
    await store.run('view.jump.6'); // the Logbook, sorted by completion, newest first
    const before = shown(store);
    const first = before[0]!;
    await store.run('task.toggleComplete', undefined, store.testing.on([first]));
    expect(store.state.lingering.get(first)).toMatchObject({ kind: 'completion', status: 'open' });
    expect(shown(store)).toEqual(before); // not sorted last, where an empty completion time goes
  });

  it('[UI-17] [FILT-14] a parent edited out of a grouped view stays in its own group, not where it is drawn dimmed above a subtask', async () => {
    const { store, core, ids } = await inboxWith(['Plan trip']);
    const [trip] = ids as [string];
    const [own, later] = [2, 3].map((n) => addDays(store.state.today, n)) as [string, string];
    await store.run('task.setDoDate', { date: own }, store.testing.on([trip]));
    await core.task({ title: 'Book hotel', parentId: trip, do_date: later }); // its group draws the trip dimmed, after its own
    await store.run('view.jump.3'); // Upcoming: grouped by do date
    await store.testing.idle();
    await store.run('task.setDoDate', { date: store.state.today }, store.testing.on([trip])); // out of Upcoming
    expect(store.state.lingering.get(trip)).toMatchObject({ place: { group: own } });
  });

  it('[CMD-33] [UI-46] a completion by another device never lingers', async () => {
    const { store, core, ids } = await inboxWith(['Plan trip']);
    await writtenElsewhere(core, 'task', ids[0]!, { status: 'done', completed_at: `${FIXTURE_TODAY}T09:00:00.000Z` });
    await store.testing.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([]);
  });

  it('[UI-17] [UI-42] a lingering task deleted stops lingering; a new task the view shows never starts', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.markProcessed', undefined, store.testing.on(ids));
    await store.run('task.delete', undefined, store.testing.on(ids));
    expect(store.state.lingering.size).toBe(0);

    await store.run('task.new', { title: 'Book train' }); // an Inbox task, shown in the Inbox
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toHaveLength(1);
  });

  it('[UI-42] [UI-59] a new task the quick filter hides stays, marked so, and says where it went when its countdown ends', async () => {
    const { store, core } = await createTestStore();
    await core.task({ title: 'Plan trip', tags: ['travel'] });
    await store.run('tag.show', { tag: 'travel' }); // All tasks, quick-filtered to #travel
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.run('task.new', { title: 'Book train' });
    const [id, entry] = [...store.state.lingering][0]!;
    expect(entry).toMatchObject({ destination: 'hidden by the quick filter', status: 'open' });
    expect(entry.kind === 'countdown' && entry.announced).toBeFalsy(); // no toast said so yet
    expect(shown(store)).toContain(id);
    await vi.waitFor(() => expect(store.state.lingering.get(id)?.startedAt).not.toBeNull());

    vi.advanceTimersByTime(LINGER_MS);
    await store.testing.idle();
    expect(store.state.toast?.message).toBe('Added to hidden by the quick filter');
    expect(shown(store)).not.toContain(id);
  });
});
