// [CMD-33] ADR 242: a click on a task right after the open list's rows changed is ignored, whatever changed them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLICK_GUARD_CAP_MS, CLICK_GUARD_MS, COMPLETE_LINGER_MS, inputNow } from '@cinnabar/ui/logic';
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

  it('[CMD-33] ADR 242’s amendment: a click narrowing a selection, handled before the move and done after its wait, acts', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    await store.run('task.toggleComplete', undefined, store.on([ids[0]!]));
    const handled = inputNow(); // its row picked here, before the row's time ends
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.idle(); // the rows moved while it waited for a second click
    store.rowClicked(ids[1]!, 'replace', handled, handled);
    await store.idle();
    expect([store.state.selection, faults]).toEqual([[ids[1]], []]);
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

  it('[CMD-33] ADR 242’s amendment: no job waits for the paint; the window ends half a second after it', async () => {
    const paints: (() => void)[] = [];
    const { store, core, ids, faults } = await inboxWith(['Plan trip'], {
      afterPaint: (then) => void paints.push(then),
    });
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'] });
    paints.length = 0;
    await core.task({ title: 'Arrived', inbox: true }); // from elsewhere: its job draws it
    await store.idle(); // done, its rows not yet painted
    expect(paints).toHaveLength(1);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    expect(store.testing.aimedBefore(inputNow())).toBe(true); // not painted yet: still open
    paints[0]!();
    vi.advanceTimersByTime(CLICK_GUARD_MS - 1);
    expect(store.testing.aimedBefore(inputNow())).toBe(true);
    vi.advanceTimersByTime(1);
    expect(store.testing.aimedBefore(inputNow())).toBe(false); // half a second after the paint
    store.rowClicked(ids[0]!, 'replace', inputNow());
    await store.idle();
    expect([store.state.selection, faults]).toEqual([[ids[0]], []]);
  });

  it('[CMD-33] ADR 242’s amendment: a page that never paints (hidden, a sleeping display) has its window ended by the cap', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const guard = clickGuard({ afterPaint: () => undefined }); // no frame ever comes
    await guard.unasked(async () => guard.moved());
    vi.advanceTimersByTime(CLICK_GUARD_CAP_MS - 1);
    expect(guard.aimedBefore(inputNow())).toBe(true);
    vi.advanceTimersByTime(1);
    expect(guard.aimedBefore(inputNow())).toBe(false);
  });

  it('[CMD-33] a job that moves rows and then fails rejects as before, and its window ends as any does', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const guard = clickGuard({ afterPaint: (then) => then() });
    await expect(
      guard.unasked(async () => {
        guard.moved();
        throw new Error('counts unreadable');
      }),
    ).rejects.toThrow('counts unreadable');
    expect(guard.aimedBefore(inputNow())).toBe(true);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    expect(guard.aimedBefore(inputNow())).toBe(false);
    guard.moved(); // after it: the person's own move, not an unasked one
    expect(guard.aimedBefore(inputNow())).toBe(false);
  });

  it('[CMD-33] a move after a job inside another has ended is still unasked: the outer job is', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const guard = clickGuard({ afterPaint: (then) => then() });
    await guard.unasked(async () => {
      await guard.unasked(async () => undefined);
      guard.moved();
    });
    expect(guard.aimedBefore(inputNow())).toBe(true);
  });

  it('[CMD-33] [UI-26] a swipe whose touch-down came before the move acts on its row; one whose touch-down came in the window is caught', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const guard = clickGuard({ afterPaint: (then) => then() });
    const before = inputNow(); // the finger went down and the row was picked
    vi.advanceTimersByTime(100);
    await guard.unasked(async () => guard.moved());
    vi.advanceTimersByTime(300); // let go in the window
    expect(guard.aimedBefore(before, before)).toBe(false); // its row was the one aimed at
    const during = inputNow();
    expect(guard.aimedBefore(during, during)).toBe(true); // picked on the moved rows, too soon
    expect(guard.aimedBefore(before)).toBe(true); // a click made then, handled now, was hit-tested on the moved rows
  });

  it('[CMD-33] [UI-26] a swipe spanning two moves is judged by the one before its touch-down', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const guard = clickGuard({ afterPaint: (then) => then() });
    await guard.unasked(async () => guard.moved());
    vi.advanceTimersByTime(100);
    const down = inputNow(); // in the first move's window
    vi.advanceTimersByTime(CLICK_GUARD_CAP_MS);
    await guard.unasked(async () => guard.moved()); // a second move before it is let go
    expect(guard.aimedBefore(down, down)).toBe(true);
  });
});
