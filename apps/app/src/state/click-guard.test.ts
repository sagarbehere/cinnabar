// [CMD-33] ADR 242: a click on a task right after the open list's rows changed is ignored, whatever changed them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLICK_GUARD_MS, COMPLETE_LINGER_MS, inputNow } from '@cinnabar/ui/logic';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { clickGuard } from './click-guard';
import { inboxWith } from './testing';

afterEach(() => void vi.useRealTimers());

describe('a click right after the list’s rows change (ADR 242)', () => {
  it('[CMD-33] after a completed task’s 2 seconds, a click on a row lower down is ignored; a moment later it selects', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    const [a, , c] = ids as [string, string, string];
    await store.rowsInView(ids);
    await store.run('task.toggleComplete', undefined, store.on([a]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle(); // its row left: the rows below moved up
    store.rowClicked(c, 'replace', inputNow());
    store.rowOpened(c, inputNow());
    await store.idle();
    expect([store.state.selection, store.state.detailOpen]).toEqual([[], false]);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    store.rowClicked(c, 'replace', inputNow());
    await store.idle();
    expect(store.state.selection).toEqual([c]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] a task arriving from elsewhere (written to storage, as sync writes) starts it too; the same rows loaded again don’t', async () => {
    const { store, core, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    vi.advanceTimersByTime(CLICK_GUARD_MS); // past the start's own loads
    await writtenElsewhere(core, 'task', ids[0]!, { title: 'Plan the trip' }); // a rename: the list loaded again, the same rows
    await store.idle();
    store.rowClicked(ids[1]!, 'replace', inputNow());
    await store.idle();
    expect(store.state.selection).toEqual([ids[1]]);
    await core.task({ title: 'Arrived', inbox: true });
    await store.idle(); // the refresh draws it: the rows below it moved down
    store.rowClicked(ids[0]!, 'replace', inputNow());
    await store.idle();
    expect(store.state.selection).toEqual([ids[1]]); // ignored
    expect(faults).toEqual([]);
  });

  it('[CMD-33] the person’s own command moves rows at their own click: it starts nothing, and the next click works', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    await store.run('task.delete', undefined, store.on([ids[0]!])); // its row goes at once: the rows below move up
    store.rowClicked(ids[2]!, 'replace', inputNow());
    await store.idle();
    expect(store.state.selection).toEqual([ids[2]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] a click that happened before the move but is handled after it (a busy page) is ignored: it was hit-tested on the moved rows', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
    const pressed = inputNow(); // before the row's time ends
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle(); // the rows moved, then the page got to the click
    store.rowClicked(ids[1]!, 'replace', pressed);
    await store.idle();
    expect(store.state.selection).toEqual([]); // the row it landed on slid there after the click was made
    expect(faults).toEqual([]);
  });

  it('[CMD-33] the person’s own command after a move closes its window: they had seen the rows as they are', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle(); // its row left: a window opens
    await store.run('edit.undo'); // the person's Undo brings it back: their own move
    store.rowClicked(ids[2]!, 'replace', inputNow());
    await store.idle();
    expect(store.state.selection).toEqual([ids[2]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] opening another view closes a window: its list isn’t the rows that moved', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle(); // a window opens
    await store.run('view.jump.4'); // Anytime
    await store.run('view.jump.1'); // and back: the Inbox's rows read afresh
    store.rowClicked(ids[1]!, 'replace', inputNow());
    await store.idle();
    expect(store.state.selection).toEqual([ids[1]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] an unasked move’s job ends once its rows are painted, and the window’s end is set then, not before', async () => {
    let hold: (() => void) | null = null;
    let holding = false;
    const painted = () => (holding ? new Promise<void>((r) => void (hold = r)) : Promise.resolve());
    const { store, core, ids, faults } = await inboxWith(['Plan trip'], { painted });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    holding = true;
    await core.task({ title: 'Arrived', inbox: true }); // from elsewhere: its job draws it, then waits for the paint
    await vi.waitFor(() => expect(hold).not.toBeNull());
    expect(store.testing.aimedBefore(inputNow() + 60_000)).toBe(true); // painted not yet: the window has no end
    holding = false;
    hold!();
    await store.idle();
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    expect(store.testing.aimedBefore(inputNow())).toBe(false); // ended half a second after the paint
    store.rowClicked(ids[0]!, 'replace', inputNow());
    await store.idle();
    expect([store.state.selection, faults]).toEqual([[ids[0]], []]);
  });

  it('[CMD-33] a job that moves rows and then fails still ends its window (its error rejects as before)', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const guard = clickGuard({ painted: async () => {} });
    await expect(
      guard.unasked(async () => {
        guard.moved();
        throw new Error('counts unreadable');
      }),
    ).rejects.toThrow('counts unreadable');
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    expect(guard.aimedBefore(inputNow())).toBe(false);
  });

  it('[CMD-33] a job inside another ends the window when the outer one is done, after all its loads', async () => {
    const guard = clickGuard({ painted: async () => {} });
    let afterInner = false;
    await guard.unasked(async () => {
      await guard.unasked(async () => guard.moved());
      afterInner = guard.aimedBefore(inputNow() + 60_000); // the outer job's loads still to come: no end yet
    });
    expect([afterInner, guard.aimedBefore(inputNow() + 60_000)]).toEqual([true, false]);
  });
});
