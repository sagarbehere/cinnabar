import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Status } from '@cinnabar/filter';
import { LINGER_MS } from '@cinnabar/ui/logic';
import type { Linger } from './app-state';
import { lingerTimers, statusChanged } from './linger';
import { createTestStore } from './testing';

const linger = (status: Status = 'open'): Linger => ({ destination: 'Upcoming', startedAt: null, status });

describe('lingering tasks', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[CMD-33] a task completed or reopened while its countdown runs is picked out; one gone, or unchanged, is not', () => {
    const lingering = new Map([['a', linger('open')], ['b', linger('done')], ['c', linger('open')], ['d', linger('open')]]);
    const now = new Map<string, Status>([['a', 'done'], ['b', 'open'], ['c', 'open']]); // d is gone
    expect(statusChanged(lingering, now)).toEqual(['a', 'b']);
  });

  it('[UI-17] a countdown ends after its time, once, and the task stops lingering', () => {
    const lingering = new Map([['a', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: 5000, now: () => Date.now(), expired });
    t.sync(() => false);
    t.sync(() => false); // syncing again doesn't start a second timer
    vi.advanceTimersByTime(4999);
    expect(expired).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(expired).toHaveBeenCalledTimes(1);
    expect(expired).toHaveBeenCalledWith(expect.objectContaining({ destination: 'Upcoming' }));
    expect(lingering.size).toBe(0);
  });

  it('[UI-17] editing pauses a countdown, and it restarts from full', () => {
    const lingering = new Map([['a', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: 5000, now: () => Date.now(), expired });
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
    const lingering = new Map([['a', linger()], ['b', linger()], ['c', linger()]]);
    const expired = vi.fn();
    const t = lingerTimers(lingering, { ms: 5000, now: () => Date.now(), expired });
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

  async function inboxWith(...titles: string[]) {
    const t = await createTestStore();
    await t.store.run('view.jump.1'); // the Inbox
    const ids: string[] = [];
    for (const title of titles) ids.push(await t.core.task({ title, inbox: true }));
    await t.store.idle();
    return { ...t, ids };
  }
  const shown = (store: Awaited<ReturnType<typeof createTestStore>>['store']) => store.state.outline.map((i) => i.id);

  it('[UI-46] [UI-17] a task edited out of the view stays, marked with where it went, until its countdown ends', async () => {
    const { store, ids, faults } = await inboxWith('Plan trip');
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await store.run('task.markProcessed', undefined, store.on(ids)); // filed out of the Inbox
    expect(store.state.lingering.get(ids[0]!)).toMatchObject({ destination: 'Anytime', announced: true, status: 'open' });
    expect(shown(store)).toEqual(ids);
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull()); // the countdown runs

    vi.advanceTimersByTime(LINGER_MS);
    await store.idle();
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store)).toEqual([]);
    expect(faults).toEqual([]);
  });

  it('[UI-17] the countdown pauses while the task is selected with a picker open, and starts again from full', async () => {
    const { store, ids } = await inboxWith('Plan trip');
    await store.run('task.markProcessed', undefined, store.on(ids));
    store.select(ids[0]!, 'replace');
    await store.idle();
    await store.run('task.setDoDate'); // the date picker, for the selected task
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).toBeNull());
    store.closePicker();
    await vi.waitFor(() => expect(store.state.lingering.get(ids[0]!)?.startedAt).not.toBeNull());
  });

  it('[CMD-33] [UI-17] a lingering task completed, or matching again after an undo, stops lingering at once', async () => {
    const { store, ids } = await inboxWith('Plan trip', 'Book train');
    await store.run('task.markProcessed', undefined, store.on(ids));
    expect([...store.state.lingering.keys()]).toEqual(ids);
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!])); // completing never lingers
    expect([...store.state.lingering.keys()]).toEqual([ids[1]]);
    expect(shown(store)).toEqual([ids[1]]);

    await store.run('edit.undo'); // the completion
    await store.run('edit.undo'); // the filing: both match the Inbox again
    expect(store.state.lingering.size).toBe(0);
    expect(shown(store).sort()).toEqual([...ids].sort());
  });

  it('[UI-17] [UI-42] a lingering task deleted stops lingering; a new task the view shows never starts', async () => {
    const { store, ids } = await inboxWith('Plan trip');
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
    expect(entry.announced).toBeUndefined(); // no toast said so yet
    expect(shown(store)).toContain(id);
    await vi.waitFor(() => expect(store.state.lingering.get(id)?.startedAt).not.toBeNull());

    vi.advanceTimersByTime(LINGER_MS);
    await store.idle();
    expect(store.state.toast?.message).toBe('Added to hidden by the quick filter');
    expect(shown(store)).not.toContain(id);
  });
});
