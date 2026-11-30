import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Status } from '@cinnabar/filter';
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
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired, held: () => false });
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
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired, held: () => false });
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

  it('[CMD-33] ADR 241: a countdown that ends while the list is held waits, its row in place, and all waiting go together at the release', () => {
    const lingering = new Map([
      ['a', linger()],
      ['b', linger()],
    ]);
    const expired = vi.fn();
    let held = true; // a pointer over the list
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired, held: () => held });
    t.sync(() => false);
    vi.advanceTimersByTime(60_000); // long past their time: still waiting, no timer of their own
    expect([expired.mock.calls.length, [...lingering.keys()]]).toEqual([0, ['a', 'b']]);
    t.sync(() => false); // a later sync (a selection change) doesn't start them again
    held = false;
    t.release();
    expect([expired.mock.calls, lingering.size]).toEqual([[[[expect.anything(), expect.anything()]]], 0]); // both in one call: one reload
    t.release(); // nothing left to release
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it('[CMD-33] ADR 241: one that matches again while waiting (undo) is stopped, and the release leaves it; editing it restarts it from full', () => {
    const lingering = new Map([
      ['a', linger()],
      ['b', linger()],
    ]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired, held: () => true });
    t.sync(() => false);
    vi.advanceTimersByTime(5000);
    t.stop('a'); // undone: it stays, as a task again
    t.sync((id) => id === 'b'); // b edited while waiting: paused, out of the waiting
    t.release();
    expect([expired.mock.calls.length, [...lingering.keys()]]).toEqual([0, ['b']]);
    expect(lingering.get('b')?.startedAt).toBeNull();
  });

  it('[UI-17] stopping ends a countdown without expiring it; stopAll ends every one', () => {
    const lingering = new Map([
      ['a', linger()],
      ['b', linger()],
      ['c', linger()],
    ]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: fiveSeconds, now: () => Date.now(), expired, held: () => false });
    t.sync(() => false);
    t.stop('a');
    expect([...lingering.keys()]).toEqual(['b', 'c']);
    t.stopAll();
    vi.advanceTimersByTime(10_000);
    expect(lingering.size).toBe(0);
    expect(expired).not.toHaveBeenCalled();
  });
});

describe('tasks that stop matching the open view (ADR 112)', () => {
  afterEach(() => vi.useRealTimers());

  const shown = (store: TestStore['store']) => store.state.outline.map((i) => i.id);

  it('[UI-46] [UI-17] a task edited out of the view stays, marked with where it went, until its countdown ends', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.run('task.markProcessed', undefined, store.on(ids)); // filed out of the Inbox
    expect(store.state.lingering.get(ids[0]!)).toMatchObject({
      destination: 'Anytime',
      announced: true,
      status: 'open',
    });
    expect(shown(store)).toEqual(ids);
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull()); // the countdown runs

    vi.advanceTimersByTime(LINGER_MS);
    await store.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([]);
    expect(faults).toEqual([]);
  });

  it('[UI-17] the countdown pauses while the task is selected with a picker open, and starts again from full', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.markProcessed', undefined, store.on(ids));
    store.select(ids[0]!, 'replace');
    await store.idle();
    await store.run('task.setDoDate'); // the date picker, for the selected task
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).toBeNull());
    store.closePicker();
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull());
  });

  it('[UI-17] [UI-102] the countdown pauses while the repeat builder is open in the picker’s place (review F4 of 11bf749)', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.markProcessed', undefined, store.on(ids));
    store.select(ids[0]!, 'replace');
    await store.idle();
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
    await store.run('task.markProcessed', undefined, store.on(ids));
    expect([...store.state.lingering.keys()]).toEqual(ids);
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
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
    await store.run('task.toggleComplete', undefined, store.on([a, b]));
    expect(store.state.toast?.message).toBe('Completed 2 tasks'); // at once
    for (const id of [a, b])
      expect(store.state.lingering.get(id)).toEqual({
        kind: 'completion',
        status: 'done',
        startedAt: expect.any(Number) as number,
      });
    expect(shown(store)).toEqual(ids);
    expect(store.state.count).toBe(1); // only Pack counts
    await store.idle();
    expect(store.state.rows.get(a)?.status).toBe('done'); // drawn ticked

    vi.advanceTimersByTime(COMPLETE_LINGER_MS - 1);
    await store.idle();
    expect(shown(store)).toEqual(ids);
    vi.advanceTimersByTime(1);
    await store.idle();
    expect(shown(store)).toEqual([c]);
    expect(store.state.toast?.message).toBe('Completed 2 tasks'); // leaving adds no toast
    expect(faults).toEqual([]);
  });

  it('[CMD-33] ADR 241: while the person works in the list, completed tasks keep their rows past their time; when the hold ends they leave together', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const [a, b, c] = ids as [string, string, string];
    await store.rowsInView(ids);
    store.holdList(true); // the pointer over the list
    await store.run('task.toggleComplete', undefined, store.on([a]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle();
    await store.run('task.toggleComplete', undefined, store.on([b])); // the next one, while the first waits
    vi.advanceTimersByTime(COMPLETE_LINGER_MS * 10);
    await store.idle();
    expect(shown(store)).toEqual(ids); // nothing moved
    store.holdList(false); // the pointer leaves the list
    await store.idle();
    expect(shown(store)).toEqual([c]); // both gone, in one move
    expect(faults).toEqual([]);
  });

  it('[CMD-33] ADR 241: leaving the view while held ends the stay at once, as it always does', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.rowsInView(ids);
    store.holdList(true);
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle();
    await store.run('view.jump.2'); // Today
    await store.run('view.jump.1'); // back to the Inbox
    await store.idle();
    expect([store.state.lingering.size, shown(store)]).toEqual([0, [ids[1]]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] [UI-17] a test’s `?linger=` sets a completion’s stay, longer or shorter than COMPLETE_LINGER_MS, as it sets a countdown (R-311)', async () => {
    for (const lingerMs of [COMPLETE_LINGER_MS * 3, COMPLETE_LINGER_MS / 2]) {
      const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack'], { timings: { lingerMs } });
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      const [a, b] = ids as [string, string];
      await store.rowsInView(ids);
      await store.run('task.toggleComplete', undefined, store.on([a]));
      await store.idle();
      vi.advanceTimersByTime(lingerMs - 1);
      await store.idle();
      expect(shown(store)).toEqual(ids); // still there, past COMPLETE_LINGER_MS when the test's stay is longer
      vi.advanceTimersByTime(1);
      await store.idle();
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
    await store.idle();
    await store.run('task.toggleComplete', undefined, store.on([parent]));
    expect(store.state.lingering.size).toBe(0); // [TREE-11] it asks first
    await store.answerAsk('all');
    await store.idle();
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
    await store.run('task.toggleComplete', { subtasks: 'all' }, store.on([parent]));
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
    await store.run('task.toggleComplete', undefined, store.on([id]));
    await store.run('view.jump.6'); // the Logbook: leaving the Inbox ended its linger
    expect([store.state.lingering.size, shown(store)]).toEqual([0, [id]]);
    await store.run('task.toggleComplete', undefined, store.on([id]));
    expect(store.state.lingering.get(id)).toMatchObject({ kind: 'completion', status: 'open' });
    await store.run('task.toggleComplete', undefined, store.on([id])); // completed again: it matches, and stays
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([id]);
  });

  it('[CMD-33] [UI-46] a completion by another device never lingers', async () => {
    const { store, core, ids } = await inboxWith(['Plan trip']);
    await writtenElsewhere(core, 'task', ids[0]!, { status: 'done', completed_at: `${FIXTURE_TODAY}T09:00:00.000Z` });
    await store.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([]);
  });

  it('[UI-17] [UI-42] a lingering task deleted stops lingering; a new task the view shows never starts', async () => {
    const { store, ids } = await inboxWith(['Plan trip']);
    await store.run('task.markProcessed', undefined, store.on(ids));
    await store.run('task.delete', undefined, store.on(ids));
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
    await store.idle();
    expect(store.state.toast?.message).toBe('Added to hidden by the quick filter');
    expect(shown(store)).not.toContain(id);
  });
});
