import { describe, expect, it, vi } from 'vitest';
import { fakeTimers } from '../testing';
import { createClickIntent, type RowClick } from './click-intent';
import { DOUBLE_CLICK_MS, DRAG_START_PX, inputNow } from './timing';

// R-154: the list's press and click rules, on fake timers. Row keys are the task ids here.

function list(selection: string[] = []) {
  const timers = fakeTimers();
  const calls: string[] = [];
  const state = { selection, editing: false, menuOpen: false, phone: false, selecting: false };
  const intent = createClickIntent<string>({
    timers,
    selection: () => state.selection,
    editing: () => state.editing,
    menuOpen: () => state.menuOpen,
    taskOf: (key) => key,
    phone: () => state.phone,
    selecting: () => state.selecting,
    select: (key, mode) => calls.push(`select ${key} ${mode}`),
    rename: (key) => calls.push(`rename ${key}`),
    openPane: () => calls.push('pane'),
    open: (key) => calls.push(`open ${key}`),
    dragStart: (id, move) => calls.push(`drag ${id} ${move}`),
  });
  return { intent, timers, calls, state };
}
const at = { x: 10, y: 10 };
const click = (key: string, o: Partial<RowClick> = {}): RowClick => ({
  key,
  shift: false,
  toggle: false,
  onTitle: false,
  at,
  detail: 1,
  inputAt: 0,
  ...o,
});

describe('a click on a row (R-154)', () => {
  it('[CMD-33] ADR 242: a click’s input time goes with its choice, through the wait to narrow too, for the app’s click guard', () => {
    const times: (number | undefined)[] = [];
    const { timers } = list(['a', 'b']);
    const seen = createClickIntent<string>({
      ...{ timers, selection: () => ['a', 'b'], editing: () => false, menuOpen: () => false, taskOf: (k: string) => k },
      ...{ phone: () => false, selecting: () => false, rename: () => {}, openPane: () => {}, dragStart: () => {} },
      select: (_key, _mode, inputAt) => void times.push(inputAt),
      open: (_key, inputAt) => void times.push(inputAt),
    });
    seen.click(click('a', { inputAt: 120 })); // one of several selected: it waits, then narrows
    timers.advance(DOUBLE_CLICK_MS);
    seen.click(click('c', { inputAt: 450 }));
    seen.doubleClick('c', 470);
    expect(times).toEqual([120, 450, 470]); // the narrowing carries the click's own time, not the wait's end
  });

  it('[CMD-33] ADR 242’s amendment: a click narrowing a selection picked its row when handled, and says so after the wait', () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const picked: (number | undefined)[] = [];
    const { timers } = list(['a', 'b']);
    const seen = createClickIntent<string>({
      ...{ timers, selection: () => ['a', 'b'], editing: () => false, menuOpen: () => false, taskOf: (k: string) => k },
      ...{ phone: () => false, selecting: () => false, rename: () => {}, openPane: () => {}, dragStart: () => {} },
      select: (_key, _mode, _inputAt, pickedAt) => void picked.push(pickedAt),
      open: () => {},
    });
    const handled = inputNow();
    seen.click(click('a', { inputAt: handled })); // one of several selected: it waits
    vi.advanceTimersByTime(DOUBLE_CLICK_MS);
    timers.advance(DOUBLE_CLICK_MS); // then narrows, its row picked before the wait
    seen.click(click('c', { inputAt: inputNow() })); // a click selecting at once: picked now
    expect(picked).toEqual([handled, undefined]);
    vi.useRealTimers();
  });

  it('[UI-55] a plain click selects just that task; ⇧ extends, ⌘ toggles (⌥ isn’t read, Q76)', () => {
    const { intent, calls } = list();
    for (const c of [
      click('a'),
      click('b', { shift: true }),
      click('c', { toggle: true }),
      click('d', { shift: true, toggle: true }),
    ])
      intent.click(c);
    expect(calls).toEqual(['select a replace', 'select b extend', 'select c toggle', 'select d extend']);
  });

  it('[UI-55] a plain click on one of several selected waits, then narrows to it; a double-click instead opens the pane for all', () => {
    const { intent, timers, calls } = list(['a', 'b']);
    intent.click(click('a'));
    expect(calls).toEqual([]);
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['select a replace']);

    const twice = list(['a', 'b']);
    twice.intent.click(click('a'));
    twice.intent.click(click('a', { detail: 2 }));
    twice.intent.doubleClick('a', 0);
    twice.timers.advance(DOUBLE_CLICK_MS);
    expect(twice.calls).toEqual(['pane']);
  });

  it('[UI-55] a click on another row before the wait ends counts from the waiting task: it is selected first', () => {
    const { intent, timers, calls } = list(['a', 'b']);
    intent.click(click('a'));
    intent.click(click('c', { shift: true }));
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['select a replace', 'select c extend']);
  });

  it('[UI-69] a click on the title of the one selected task opens the row editor once no second click follows', () => {
    const { intent, timers, calls } = list(['a']);
    intent.click(click('a', { onTitle: true })); // ⌥ isn't read: a click carries only ⇧ and ⌘ (Q76)
    timers.advance(DOUBLE_CLICK_MS - 1);
    expect(calls).toEqual(['select a replace']);
    timers.advance(1);
    expect(calls).toEqual(['select a replace', 'rename a']);
  });

  it('[UI-69] nothing else opens it: off the title, ⇧ or ⌘, an unselected task, one of several, while editing, a double-click, a key', () => {
    type Case = {
      selection: string[];
      click: RowClick;
      editing?: boolean;
      after?: (intent: ReturnType<typeof list>['intent']) => void;
    };
    const onTitle = click('a', { onTitle: true });
    const cases: Case[] = [
      { selection: ['a'], click: click('a') },
      { selection: ['a'], click: { ...onTitle, shift: true } },
      { selection: ['a'], click: { ...onTitle, toggle: true } },
      { selection: ['b'], click: onTitle },
      { selection: ['a', 'b'], click: onTitle },
      { selection: ['a'], click: onTitle, editing: true },
      { selection: ['a'], click: onTitle, after: (intent) => intent.doubleClick('a', 0) },
      { selection: ['a'], click: onTitle, after: (intent) => intent.cancelEdit() }, // a key, or the selection changing
    ];
    for (const c of cases) {
      const l = list(c.selection);
      l.state.editing = c.editing ?? false;
      l.intent.click(c.click);
      c.after?.(l.intent);
      l.timers.advance(DOUBLE_CLICK_MS);
      expect(
        l.calls.filter((call) => call.startsWith('rename')),
        JSON.stringify(c),
      ).toEqual([]);
    }
  });
});

describe('a press on a row (R-154)', () => {
  it('[UI-18] [UI-69] a press that moves DRAG_START_PX starts a drag of its task, once; less is still a click, which may open the editor', () => {
    const { intent, timers, calls } = list(['a']);
    expect(intent.press('a', at)).toBe(true);
    expect(intent.move({ x: at.x + DRAG_START_PX - 1, y: at.y }, 'small')).toBe(false);
    intent.click(click('a', { onTitle: true, at: { x: at.x + DRAG_START_PX - 1, y: at.y } }));
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['select a replace', 'rename a']);

    const dragged = list(['a']);
    dragged.intent.press('a', at);
    dragged.intent.click(click('a', { onTitle: true }));
    expect(dragged.intent.move({ x: at.x, y: at.y + DRAG_START_PX }, 'far')).toBe(true);
    expect(dragged.intent.move({ x: at.x, y: at.y + 2 * DRAG_START_PX }, 'farther')).toBe(false);
    dragged.timers.advance(DOUBLE_CLICK_MS);
    expect(dragged.calls).toEqual(['select a replace', 'drag a far']); // the drag cancelled the editor's wait
  });

  it('[UI-69] the click that ends a drag doesn’t open the editor; a press that can’t drag still marks where it went down', () => {
    const { intent, timers, calls } = list(['a']);
    expect(intent.press(null, at)).toBe(false); // on the checkbox, the chevron, or not the primary button
    expect(intent.move({ x: 100, y: 100 }, 'far')).toBe(false);
    intent.click(click('a', { onTitle: true, at: { x: 100, y: 100 } }));
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['select a replace']);
  });

  it('[UI-18] a released or cancelled press starts no drag later (R-205: a touch scroll ends in pointercancel)', () => {
    const { intent, calls } = list();
    intent.press('a', at);
    intent.release();
    expect(intent.move({ x: 100, y: 100 }, 'later')).toBe(false);
    expect(calls).toEqual([]);
  });

  it('[UI-50] [UI-18] a press that opened the menu by a long-press drags nothing after, nor does one moved while a menu is open (a new press reaches no row then: layer-dismiss.ts)', () => {
    const { intent, calls, state } = list();
    intent.press('a', at);
    state.menuOpen = true; // the long-press's right-click opened it, the finger still down
    expect(intent.move({ x: at.x, y: at.y + 3 * DRAG_START_PX }, 'same finger')).toBe(false);
    state.menuOpen = false;
    expect(intent.move({ x: at.x, y: at.y + 4 * DRAG_START_PX }, 'same finger, menu gone')).toBe(false); // that press has ended
    intent.press('b', at);
    state.menuOpen = true;
    expect(intent.move({ x: at.x, y: at.y + 3 * DRAG_START_PX }, 'menu opened meanwhile')).toBe(false);
    state.menuOpen = false;
    expect(intent.press('b', at)).toBe(true); // once it has closed, a press may drag again
    expect(intent.move({ x: at.x, y: at.y + 3 * DRAG_START_PX }, 'after')).toBe(true);
    expect(calls).toEqual(['drag b after']);
  });
});

describe('a tap on a row on the phone (ADR 173 decisions 1 and 4, D80)', () => {
  it('[UI-84] a tap opens the task at once, on its title too, with no wait and no row editor; a quick second tap does nothing more', () => {
    const { intent, timers, calls, state } = list(['a']);
    state.phone = true;
    intent.click(click('a', { onTitle: true }));
    intent.click(click('a', { detail: 2 }));
    intent.doubleClick('a', 0);
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['open a']);
  });

  it('[UI-85] in the selection mode a tap adds the task to the selection or takes it out, one of several included, with no wait', () => {
    const { intent, timers, calls, state } = list(['a', 'b']);
    state.phone = true;
    state.selecting = true;
    intent.click(click('a'));
    intent.click(click('c'));
    intent.click(click('c', { detail: 2 })); // a quick second tap takes it back out (review F6 of b0510f9)
    intent.doubleClick('c', 0);
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['select a toggle', 'select c toggle', 'select c toggle']);
  });

  it('[UI-85] D96: on an iPad (the desktop’s arrangement) in the selection mode, a quick second tap toggles again and opens nothing (review F1 of da621b1)', () => {
    const { intent, timers, calls, state } = list(['a']);
    state.selecting = true;
    intent.click(click('c'));
    intent.click(click('c', { detail: 2 }));
    intent.doubleClick('c', 0);
    timers.advance(DOUBLE_CLICK_MS);
    expect(calls).toEqual(['select c toggle', 'select c toggle']);
  });
});
