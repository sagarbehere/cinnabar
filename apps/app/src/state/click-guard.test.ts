// [CMD-33] ADR 242: a click on a task right after the open list's rows changed is ignored, whatever changed them.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CLICK_GUARD_CAP_MS, CLICK_GUARD_MS, COMPLETE_LINGER_MS, inputNow } from '@cinnabar/ui/logic';
import { writtenElsewhere } from '@cinnabar/core/testing';
import { readWakeLog } from '@cinnabar/core';
import { memoryWakes } from '../dev-wakes';
import { clickGuard, type GuardNote } from './click-guard';
import { fakeClocks, fakePage, inboxWith } from './testing';

afterEach(() => void vi.useRealTimers());

/** The guard on (not only watching), noting nothing. */
const ON = { watches: false, noted: () => undefined, life: fakePage().life };

describe('a click right after the list’s rows change (ADR 242)', () => {
  it('[CMD-33] after a completed task’s 2 seconds, a click on a row lower down is ignored; a moment later it selects', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    const [a, , c] = ids as [string, string, string];
    await store.rowsInView(ids);
    await store.run('task.toggleComplete', undefined, store.testing.on([a]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle(); // its row left: the rows below moved up
    store.rowClicked(c, 'replace', inputNow());
    store.rowOpened(c, inputNow());
    await store.testing.idle();
    expect([store.state.selection, store.state.detailOpen]).toEqual([[], false]);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    store.rowClicked(c, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([c]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] a task arriving from elsewhere (written to storage, as sync writes) starts it too; the same rows loaded again don’t', async () => {
    const { store, core, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    vi.advanceTimersByTime(CLICK_GUARD_MS); // past the start's own loads
    await writtenElsewhere(core, 'task', ids[0]!, { title: 'Plan the trip' }); // a rename: the list loaded again, the same rows
    await store.testing.idle();
    store.rowClicked(ids[1]!, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[1]]);
    await core.task({ title: 'Arrived', inbox: true });
    await store.testing.idle(); // the refresh draws it: the rows below it moved down
    store.rowClicked(ids[0]!, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[1]]); // ignored
    expect(faults).toEqual([]);
  });

  it('[CMD-33] the person’s own command moves rows at their own click: it starts nothing, and the next click works', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    await store.run('task.delete', undefined, store.testing.on([ids[0]!])); // its row goes at once: the rows below move up
    store.rowClicked(ids[2]!, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[2]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] a click that happened before the move but is handled after it (a busy page) is ignored: it was hit-tested on the moved rows', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    const pressed = inputNow(); // before the row's time ends
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle(); // the rows moved, then the page got to the click
    store.rowClicked(ids[1]!, 'replace', pressed);
    await store.testing.idle();
    expect(store.state.selection).toEqual([]); // the row it landed on slid there after the click was made
    expect(faults).toEqual([]);
  });

  it('[CMD-33] ADR 242’s amendment: a click narrowing a selection, handled before the move and done after its wait, acts', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    const handled = inputNow(); // its row picked here, before the row's time ends
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle(); // the rows moved while it waited for a second click
    store.rowClicked(ids[1]!, 'replace', handled, handled);
    await store.testing.idle();
    expect([store.state.selection, faults]).toEqual([[ids[1]], []]);
  });

  it('[CMD-33] the person’s own command after a move closes its window: they had seen the rows as they are', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle(); // its row left: a window opens
    await store.run('edit.undo'); // the person's Undo brings it back: their own move
    store.rowClicked(ids[2]!, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[2]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] opening another view closes a window: its list isn’t the rows that moved', async () => {
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Pack']);
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    await store.run('task.toggleComplete', undefined, store.testing.on([ids[0]!]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle(); // a window opens
    await store.run('view.jump.4'); // Anytime
    await store.run('view.jump.1'); // and back: the Inbox's rows read afresh
    store.rowClicked(ids[1]!, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([ids[1]]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] ADR 242’s amendment: no job waits for the paint; the window ends half a second after it', async () => {
    const paints: (() => void)[] = [];
    const { store, core, ids, faults } = await inboxWith(['Plan trip'], {
      afterPaint: (then) => void paints.push(then),
    });
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    paints.length = 0;
    await core.task({ title: 'Arrived', inbox: true }); // from elsewhere: its job draws it
    await store.testing.idle(); // done, its rows not yet painted
    expect(paints).toHaveLength(1);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    expect(store.testing.ignored('select', inputNow())).toBe(true); // not painted yet: still open
    paints[0]!();
    vi.advanceTimersByTime(CLICK_GUARD_MS - 1);
    expect(store.testing.ignored('select', inputNow())).toBe(true);
    vi.advanceTimersByTime(1);
    expect(store.testing.ignored('select', inputNow())).toBe(false); // half a second after the paint
    store.rowClicked(ids[0]!, 'replace', inputNow());
    await store.testing.idle();
    expect([store.state.selection, faults]).toEqual([[ids[0]], []]);
  });

  it('[CMD-33] ADR 242’s amendment: a page that never paints (hidden, a sleeping display) has its window ended by the cap', async () => {
    fakeClocks(['performance']);
    const guard = clickGuard({ afterPaint: () => undefined, ...ON }); // no frame ever comes
    await guard.unasked('elsewhere', async () => guard.moved());
    vi.advanceTimersByTime(CLICK_GUARD_CAP_MS - 1);
    expect(guard.ignored('select', inputNow())).toBe(true);
    vi.advanceTimersByTime(1);
    expect(guard.ignored('select', inputNow())).toBe(false);
  });

  it('[CMD-33] a job that moves rows and then fails rejects as before, and its window ends as any does', async () => {
    fakeClocks(['performance']);
    const guard = clickGuard({ afterPaint: (then) => then(), ...ON });
    await expect(
      guard.unasked('elsewhere', async () => {
        guard.moved();
        throw new Error('counts unreadable');
      }),
    ).rejects.toThrow('counts unreadable');
    expect(guard.ignored('select', inputNow())).toBe(true);
    vi.advanceTimersByTime(CLICK_GUARD_MS);
    expect(guard.ignored('select', inputNow())).toBe(false);
    guard.moved(); // after it: the person's own move, not an unasked one
    expect(guard.ignored('select', inputNow())).toBe(false);
  });

  it('[CMD-33] a move after a job inside another has ended is still unasked: the outer job is', async () => {
    fakeClocks(['performance']);
    const guard = clickGuard({ afterPaint: (then) => then(), ...ON });
    await guard.unasked('elsewhere', async () => {
      await guard.unasked('elsewhere', async () => undefined);
      guard.moved();
    });
    expect(guard.ignored('select', inputNow())).toBe(true);
  });

  it('[CMD-33] [UI-26] a swipe whose touch-down came before the move acts on its row; one whose touch-down came in the window is caught', async () => {
    fakeClocks(['performance']);
    const guard = clickGuard({ afterPaint: (then) => then(), ...ON });
    const before = inputNow(); // the finger went down and the row was picked
    vi.advanceTimersByTime(100);
    await guard.unasked('elsewhere', async () => guard.moved());
    vi.advanceTimersByTime(300); // let go in the window
    expect(guard.ignored('swipe', before, before)).toBe(false); // its row was the one aimed at
    const during = inputNow();
    expect(guard.ignored('swipe', during, during)).toBe(true); // picked on the moved rows, too soon
    expect(guard.ignored('select', before)).toBe(true); // a click made then, handled now, was hit-tested on the moved rows
  });

  it('[CMD-33] [UI-26] a swipe spanning two moves is judged by the one before its touch-down', async () => {
    fakeClocks(['performance']);
    const guard = clickGuard({ afterPaint: (then) => then(), ...ON });
    await guard.unasked('elsewhere', async () => guard.moved());
    vi.advanceTimersByTime(100);
    const down = inputNow(); // in the first move's window
    vi.advanceTimersByTime(CLICK_GUARD_CAP_MS);
    await guard.unasked('elsewhere', async () => guard.moved()); // a second move before it is let go
    expect(guard.ignored('swipe', down, down)).toBe(true);
  });
});

describe('the guard watching, for a week (ADR 242’s amendment, decision 4)', () => {
  it('[CMD-33] [UI-113] a click it would ignore goes through, and the diagnostic log says which input, when, and what moved the rows', async () => {
    const log = memoryWakes(() => Date.now()); // a log without wakes, as the Mac's
    const { store, ids, faults } = await inboxWith(['Plan trip', 'Book train', 'Pack'], {
      clickGuardWatches: true,
      log,
    });
    fakeClocks(['setTimeout', 'clearTimeout', 'Date', 'performance']);
    const [a, , c] = ids as [string, string, string];
    await store.rowsInView(ids);
    await store.run('task.toggleComplete', undefined, store.testing.on([a]));
    vi.advanceTimersByTime(COMPLETE_LINGER_MS);
    await store.testing.idle(); // its row left: the rows below moved up
    vi.advanceTimersByTime(300);
    store.rowClicked(c, 'replace', inputNow());
    await store.testing.idle();
    expect(store.state.selection).toEqual([c]); // went through
    const lines = readWakeLog(await log.read()).filter((e) => e.step === 'guarded');
    expect(lines.map((e) => e.detail)).toEqual([
      'Click guard (watching): a click selecting a row 0.3\u00a0s after the rows moved (the ticked tasks leaving); it went through',
    ]);
    expect(faults).toEqual([]);
  });

  it('[CMD-33] each move’s cause: a countdown’s end, another device’s change, the clock; a click outside every window is noted nowhere', async () => {
    fakeClocks(['performance']);
    const notes: GuardNote[] = [];
    const guard = clickGuard({
      afterPaint: (then) => then(),
      watches: true,
      noted: (n) => void notes.push(n),
      life: fakePage().life,
    });
    for (const cause of ['countdown', 'elsewhere', 'clock'] as const) {
      await guard.unasked(cause, async () => guard.moved());
      expect(guard.ignored('checkbox', inputNow())).toBe(false); // watching: it goes through
      vi.advanceTimersByTime(CLICK_GUARD_MS);
      expect(guard.ignored('checkbox', inputNow())).toBe(false);
    }
    expect(notes).toEqual(
      (['countdown', 'elsewhere', 'clock'] as const).map((cause) => ({
        kind: 'caught',
        input: 'checkbox',
        afterMs: 0,
        cause,
      })),
    );
  });

  /** A watching guard on a page loaded as `loaded`, whose paints a test runs (`paint`), and what it noted. */
  function watching(loaded: DocumentVisibilityState = 'visible') {
    fakeClocks(['performance']);
    const page = fakePage(loaded);
    const notes: GuardNote[] = [];
    const paints: (() => void)[] = [];
    const guard = clickGuard({
      afterPaint: (then) => void paints.push(then),
      watches: true,
      noted: (n) => void notes.push(n),
      life: page.life,
    });
    const moved = () => guard.unasked('elsewhere', async () => guard.moved());
    return { notes, moved, paint: () => paints.shift()!(), page };
  }

  it('[CMD-33] [UI-113] a move whose rows were painted after the cap is noted, with how long the paint took', async () => {
    const { notes, moved, paint } = watching();
    await moved();
    vi.advanceTimersByTime(CLICK_GUARD_CAP_MS);
    paint(); // at the cap: not after it
    await moved();
    vi.advanceTimersByTime(CLICK_GUARD_CAP_MS + 300);
    paint();
    expect(notes).toEqual([{ kind: 'late', afterMs: CLICK_GUARD_CAP_MS + 300, cause: 'elsewhere' }]);
  });

  it('[CMD-33] [UI-113] a move made while the page is hidden, painted when it is shown again, is no late paint', async () => {
    const { notes, moved, paint, page } = watching();
    page.show('hidden');
    await moved(); // a sync change in a background wake
    vi.advanceTimersByTime(3_600_000); // an hour hidden
    page.show('visible');
    paint(); // shown again
    expect(notes).toEqual([]);
  });

  it('[CMD-33] [UI-113] a move made in a page loaded hidden (iOS’s launch for a wake), painted at its first showing, is no late paint', async () => {
    const { notes, moved, paint, page } = watching('hidden');
    await moved(); // another device's change, synced in the wake
    vi.advanceTimersByTime(3_600_000); // until the person first opens the app
    page.show('visible');
    paint();
    expect(notes).toEqual([]);
  });
});
