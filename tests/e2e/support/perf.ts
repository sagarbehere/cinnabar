// The performance specs' reach into the app (`tests/perf/*.spec.ts`, ADR 178, ADR 186): their dev-hook calls, typed,
// here with the other helpers (ADR 058, R-325), so a renamed hook fails the type check, not a sweep run alone.
import type { Page } from '@playwright/test';
import type { BareCommandId } from '../../../packages/core/src/commands/args';
import { OTHER_DEVICE } from '../../../packages/core/src/tables';
import { withHooks } from './hooks';
import { HOST_KEYS } from './platform';

/** [UI-36] A view's first open by its key: the key, the queue's job (the query, the rows) and the next frame, timed in the page. */
export const timedViewOpen = (page: Page, key: string): Promise<number> =>
  withHooks(
    page,
    async (h, a) => {
      const start = performance.now();
      window.dispatchEvent(
        new KeyboardEvent('keydown', { key: a.key, metaKey: a.mac, ctrlKey: !a.mac, bubbles: true }),
      );
      await h.__cinnabar.testing.idle();
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
      return performance.now() - start;
    },
    { key, mac: HOST_KEYS === 'mac' },
  );

/** Marks in the page when the list is next laid out again (the outline's identity changes: `listAt`) and when the next press starts (`clickAt`). */
export const watchListLaidOut = (page: Page): Promise<void> =>
  withHooks(page, (h) => {
    const w = window as unknown as { listAt?: number; clickAt?: number };
    const before = h.__cinnabar.state.outline;
    delete w.listAt;
    window.addEventListener('pointerdown', () => void (w.clickAt = performance.now()), { capture: true, once: true });
    const watch = () =>
      h.__cinnabar.state.outline !== before ? void (w.listAt = performance.now()) : requestAnimationFrame(watch);
    requestAnimationFrame(watch);
  });

/**
 * ADR 179: a fast flick through the open list, a screen a frame for 60 frames; then how long until every row in view has
 * its data (the title comes with the outline, the chips with the row). A probe that can't see its rows fails, not waits.
 */
export const flickThroughList = (
  page: Page,
): Promise<{ worstFrameMs: number; p95FrameMs: number; filledMs: number; scrolledPx: number }> =>
  withHooks(page, async (h) => {
    const tree = document.querySelector('[role=tree]') as HTMLElement;
    let scroller = tree.parentElement as HTMLElement;
    while (scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement as HTMLElement;
    const frames: number[] = [];
    let last = performance.now();
    for (let i = 0; i < 60; i++) {
      scroller.scrollTop += scroller.clientHeight;
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
      frames.push(performance.now() - last);
      last = performance.now();
    }
    const stopped = performance.now();
    const unloaded = () =>
      [...tree.querySelectorAll<HTMLElement>('[role=treeitem]')].flatMap((el) =>
        h.__cinnabar.state.rows.has(el.dataset.task ?? '') ? [] : [el.dataset.task ?? el.id],
      );
    for (let frame = 0; unloaded().length; frame++) {
      if (frame > 600) throw new Error(`Rows in view never loaded: ${unloaded().join(', ')}`); // about 10 s
      await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    }
    frames.sort((a, b) => a - b);
    return {
      worstFrameMs: frames.at(-1) ?? 0,
      p95FrameMs: frames[Math.floor(frames.length * 0.95)] ?? 0,
      filledMs: performance.now() - stopped,
      scrolledPx: scroller.scrollTop,
    };
  });

/** Whether something is over the list: a picker, a screen, a dialog or menu, a field with the focus (the entry row, a rename), or the list hidden (the phone's pane). */
export const overTheList = (page: Page): Promise<boolean> =>
  withHooks(
    page,
    (h) =>
      !!h.__cinnabar.state.picker ||
      h.__cinnabar.shown.value !== 'list' ||
      !!document.querySelector('[role=dialog],[role=alertdialog],[role=menu]') ||
      !!document.activeElement?.matches('input,textarea,[contenteditable]') ||
      !document.querySelector('[role=tree]')?.checkVisibility(),
  );

/** Selects the list's first task alone (`first`), or nothing, and waits for the queue. */
export const selectFirstOrNone = (page: Page, first: boolean): Promise<void> =>
  withHooks(
    page,
    async (h, one) => {
      const id = h.__cinnabar.listRows.value.find((r) => r.kind === 'task')?.id;
      if (one && id) h.__cinnabar.testing.select(id, 'replace');
      if (!one) h.__cinnabar.state.selection.forEach((selected) => h.__cinnabar.testing.select(selected, 'toggle'));
      await h.__cinnabar.testing.idle();
    },
    first,
  );

/** The commands the open palette lists, by id and title. */
export const paletteItems = (page: Page): Promise<{ id: BareCommandId; title: string }[]> =>
  withHooks(page, (h) =>
    (h.__cinnabar.pickerProps()?.items ?? []).flatMap((i) =>
      'pick' in i && i.pick.kind === 'command' ? [{ id: i.pick.id, title: i.label }] : [],
    ),
  );

/** What the sweep runs: a command as the palette's Enter runs it, or the undo (as a toast's Undo runs it) or redo after it. */
export type SweepStep = { kind: 'command'; id: BareCommandId } | { kind: 'undo' } | { kind: 'redo' };

/** B-94: runs `step` and waits for the queue to be idle (what it queued after it too); the time between, in the page. */
export const runToIdle = (page: Page, step: SweepStep): Promise<number> =>
  withHooks(
    page,
    async (h, s) => {
      const started = performance.now();
      if (s.kind === 'command')
        await h.__cinnabar.onPick(s); // its turn in the queue, as Enter's
      else if (s.kind === 'undo')
        await h.__cinnabar.run('edit.undo', { version: h.__cinnabar.testing.undoVersion() }); // as a toast's Undo, for the history now: the phone's toast may be gone (R-364)
      else await h.__cinnabar.run('edit.redo');
      await h.__cinnabar.testing.idle();
      return performance.now() - started;
    },
    step,
  );

/** R-364: the undo history's version now; a command that records an undo step moves it on, however long its toast lasts. */
export const undoVersion = (page: Page): Promise<number> => withHooks(page, (h) => h.__cinnabar.testing.undoVersion());

/** Runs commands by id, one after another, then waits for the queue: a context's set-up. */
export const runCommands = (
  page: Page,
  ids: readonly (
    | 'edit.undo'
    | 'selection.all'
    | 'selection.start'
    | 'task.delete'
    | 'task.inboxYes'
    | 'trash.open'
    | 'view.quickFilter'
  )[],
): Promise<void> =>
  withHooks(
    page,
    async (h, all) => {
      for (const id of all) await h.__cinnabar.run(id);
      await h.__cinnabar.testing.idle();
    },
    ids,
  );

/**
 * [CMD-62] ADR 218: three sidebar groups, each holding a view of its own (made once; a second call finds them), and the
 * middle group's view open: where the palette offers the group commands, *Move sidebar group up* and *down* both.
 */
export const middleGroupView = (page: Page): Promise<void> =>
  withHooks(page, async (h) => {
    const s = h.__cinnabar;
    for (const name of ['Sweep A', 'Sweep B', 'Sweep C']) {
      if (!s.state.groups.some((g) => g.name === name)) await s.run('group.create', { name });
      await s.testing.idle();
      const group = s.state.groups.find((g) => g.name === name)!.id;
      if (!s.state.views.some((v) => v.name === `${name} view`))
        await s.run('view.save', { view: { name: `${name} view`, filter: { all: [] }, sidebar_group_id: group } });
      await s.testing.idle();
    }
    await s.openFromSidebar(s.state.views.find((v) => v.name === 'Sweep B view')!.id);
    await s.testing.idle();
  });

/** [UI-59] Types `text` into the quick filter's field (open), and waits for the queue. */
export const typeQuickFilter = (page: Page, text: string): Promise<void> =>
  withHooks(
    page,
    async (h, t) => {
      await h.__cinnabar.quick.type(t);
      await h.__cinnabar.testing.idle();
    },
    text,
  );

/** [CMD-32] Selects the Trash's first row (open); refuses an empty Trash, whose commands would time nothing. */
export const selectFirstInTrash = (page: Page): Promise<void> =>
  withHooks(page, async (h) => {
    const first = h.__cinnabar.state.trash.items[0]?.id;
    if (!first) throw new Error('the Trash is empty'); // review note N1 of 48fec02
    h.__cinnabar.trashActions.select(first);
    await h.__cinnabar.testing.idle();
  });

/** The open list narrowed by the open quick filter to `text`, then Select all; how many tasks are selected. */
export const selectAllNarrowed = (page: Page, text: string): Promise<number> =>
  withHooks(
    page,
    async (h, t) => {
      await h.__cinnabar.quick.type(t);
      await h.__cinnabar.testing.idle();
      await h.__cinnabar.run('selection.all');
      await h.__cinnabar.testing.idle();
      return h.__cinnabar.state.selection.length;
    },
    text,
  );

/** [DATA-57] How many done copies of a series are stored, live or not, counted in the page. */
export const doneCopies = (page: Page): Promise<number> =>
  withHooks(page, async (h) => ((await h.__reads.synced()).task ?? []).filter((t) => t.repeat_of).length);

/** Runs command `id` on what is selected, as its key does, and times it to the queue idle. */
export const commandToIdle = (page: Page, id: BareCommandId): Promise<number> =>
  withHooks(
    page,
    async (h, c) => {
      const started = performance.now();
      await h.__cinnabar.run(c);
      await h.__cinnabar.testing.idle();
      return performance.now() - started;
    },
    id,
  );

/** [CMD-58] Sets a repeat on the selection, as the picker's Enter does (`phrase`), or removes it (null): the sweep's repeating task. */
export const repeatSelection = (page: Page, phrase: string | null): Promise<void> =>
  withHooks(
    page,
    async (h, p) => {
      if (p === null) await h.__cinnabar.run('task.removeRepeat');
      else await h.__cinnabar.run('task.setRepeat', { phrase: p });
      await h.__cinnabar.testing.idle();
    },
    phrase,
  );

/**
 * [UI-103] A done occurrence as another device's step leaves one, selected alone, or (`made` false) the task as it was:
 * the second task without subtasks made the done copy of the first (its live series), by `id` order (the large dataset's
 * top-level tasks all have subtasks).
 */
export const doneOccurrence = (page: Page, made: boolean): Promise<void> =>
  withHooks(
    page,
    async (h, { on, otherDevice }) => {
      const { storage } = h.__reads;
      const [series, copy] = await storage.query<{ id: string }>({
        sql: 'SELECT id FROM task t WHERE NOT EXISTS (SELECT 1 FROM task c WHERE c.parent_id = t.id) ORDER BY id LIMIT 2',
        params: [],
      });
      // Status and its completion time move together (§4 rule 6); the copy keeps an ordinary id, malformed on purpose: a row of the large list,
      // so the sweep times the list it was. Raw `mutate`, not syncedChange (ADR 049): that finds its row by title, and the large list's titles repeat.
      // arch-exception(done-copy-by-hand): a done copy written by hand, in the page, where core's `doneCopyStored` can't run
      const values = on
        ? { status: 'done', completed_at: new Date().toISOString(), repeat_of: series!.id, repeat_date: '2026-09-20' }
        : { status: 'open', completed_at: null, repeat_of: null, repeat_date: null };
      await storage.mutate([
        { type: 'update', table: 'task', id: copy!.id, values: { ...values, updated_by: otherDevice } },
      ]);
      await h.__cinnabar.testing.idle(); // the refresh the change posted
      if (on) h.__cinnabar.testing.select(copy!.id, 'replace');
      await h.__cinnabar.testing.idle();
    },
    { on: made, otherDevice: OTHER_DEVICE },
  );
