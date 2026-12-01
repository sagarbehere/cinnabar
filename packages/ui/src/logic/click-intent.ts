// [UI-55] [UI-69] [UI-18] What a press and a click on a row of the list mean (R-154): select, wait for a possible
// second click (to narrow a selection, or to open the row editor), or start a drag. The list binds it to its rows'
// events; a touch long-press is `long-press.ts`'s, which gives way at the same `movedPast` (R-206, R-301). Its waits run on
// injected timers. [UI-84] [UI-85] In the phone's arrangement a tap opens the task, or in the selection mode adds it to
// the selection or takes it out: no wait, no row editor (ADR 173 decisions 1 and 4).
import { dragThreshold } from './press-kind';
import { DOUBLE_CLICK_MS, inputNow, movedPast, type Point, type Timers } from './timing';

/** How a click selects: just this task, a range to it from the anchor, or this one added or taken out. */
type SelectMode = 'replace' | 'extend' | 'toggle';

/** A click on a row, as the list reads it from its event. */
export interface RowClick {
  key: string;
  shift: boolean;
  /** ⌘, or Ctrl on Linux and Windows. */
  toggle: boolean;
  /** On the task's title, where a click may open the row editor ([UI-69]). */
  onTitle: boolean;
  at: Point;
  /** Which click of a run this is: 2 for a double-click's second. */
  detail: number;
  /** [CMD-33] ADR 242: when it happened (its event's `timeStamp`), carried through the waits for the app's click guard. */
  inputAt: number;
}

interface ClickIntentDeps<E> {
  timers: Timers;
  /** How long a click waits for a second one (`DOUBLE_CLICK_MS`, shortened by a test). */
  waitMs?: number | undefined;
  /** The selected tasks and whether a row is being edited, as they are at the click. */
  selection: () => readonly string[];
  editing: () => boolean;
  /** [UI-50] Whether the right-click menu is open: a press then starts no drag. */
  menuOpen: () => boolean;
  /** [UI-84] The phone's arrangement, and [UI-85] its selection mode. */
  phone: () => boolean;
  selecting: () => boolean;
  /** The task a row shows. */
  taskOf: (key: string) => string;
  /**
   * `inputAt`: the click's time ([CMD-33] ADR 242); none for a choice that is no click (a lifted row let go). `pickedAt`:
   * when the click was handled and its row picked, if before this call (after the narrowing wait); else now.
   */
  select: (key: string, mode: SelectMode, inputAt?: number, pickedAt?: number) => void;
  /** [UI-69] Opens the row editor on the row. */
  rename: (key: string) => void;
  /** [UI-55] A double-click on one of several selected: the pane for all of them. */
  openPane: () => void;
  /** A double-click on a row. */
  open: (key: string, inputAt: number) => void;
  /** [UI-18] A press that moved far enough: a drag of its task, with the move that started it. */
  dragStart: (id: string, move: E) => void;
}

/** [UI-55] [UI-69] Q76: a click without ⇧, ⌘ or Ctrl; ⌥ makes no difference. */
const plainClick = (c: Pick<RowClick, 'shift' | 'toggle'>): boolean => !c.shift && !c.toggle;

/** [UI-18] A press on a row, which becomes a drag once it moves `DRAG_START_PX`; and where the last press went down. */
function pressTracker<E>(d: Pick<ClickIntentDeps<E>, 'dragStart' | 'menuOpen'>, cancelEdit: () => void) {
  let pressedAt: Point | null = null;
  const drag = dragThreshold<string>(); // R-519: the sidebar's press drags by the same rule
  return {
    /** Whether a click at `at` is where the last press went down: a click that ends a drag doesn't open the editor. */
    still: (at: Point) => !pressedAt || !movedPast(pressedAt, at),
    /** A press on a row; `id` is its task when the press may become a drag, else null. Returns whether it may. (A new press while a menu is open never reaches a row: `layer-dismiss.ts`, B-107.) */
    press(id: string | null, at: Point): boolean {
      pressedAt = at;
      drag.press(id, at);
      return id !== null;
    },
    /**
     * The pointer moved while pressed: past `DRAG_START_PX` the press is a drag. Returns whether it started one.
     * [UI-50] While the menu is open (a long-press opened it), the press ends instead: it drags nothing after.
     */
    move(at: Point, event: E): boolean {
      if (drag.held() && d.menuOpen()) drag.release();
      const id = drag.move(at);
      if (id === null) return false;
      cancelEdit();
      d.dragStart(id, event);
      return true;
    },
    /** The press ended, lifted or cancelled (R-205: a touch scroll ends in `pointercancel`): no drag from it. */
    release: drag.release,
  };
}

/** [UI-55] [UI-69] The waits a click starts: to narrow a selection of several, and to open the row editor. */
function clickWaits<E>(d: ClickIntentDeps<E>) {
  const waitMs = d.waitMs ?? DOUBLE_CLICK_MS;
  // [UI-55] A plain click on one task of a selection of several waits for a possible second click: a double-click
  // opens the pane for all of them; a single click then selects just that task.
  let reduce: { timer: unknown; key: string; inputAt: number; pickedAt: number } | null = null;
  const cancelReduce = () => {
    if (reduce) d.timers.clear(reduce.timer);
    reduce = null;
  };
  // [UI-69] A click on the title of the one selected task opens the row editor, once it's clear no second click
  // follows. A double-click, another click, a key or a drag in the meantime cancels it.
  let editTimer: unknown = null;
  const cancelEdit = () => {
    if (editTimer !== null) d.timers.clear(editTimer);
    editTimer = null;
  };
  return {
    cancelReduce,
    cancelEdit,
    waitToEdit(key: string) {
      editTimer = d.timers.set(() => {
        editTimer = null;
        d.rename(key);
      }, waitMs);
    },
    /** [CMD-33] ADR 242's amendment, decision 3: the click picked its row now, so the guard judges it by now, after the wait. */
    waitToNarrow(key: string, inputAt: number) {
      const pickedAt = inputNow();
      reduce = {
        key,
        inputAt,
        pickedAt,
        timer: d.timers.set(() => {
          reduce = null;
          d.select(key, 'replace', inputAt, pickedAt);
        }, waitMs),
      };
    },
    /** A click on another row ends the narrowing wait: select just the waiting task now, then apply that click. */
    flushReduce() {
      if (!reduce) return;
      const { key, inputAt, pickedAt } = reduce;
      cancelReduce();
      d.select(key, 'replace', inputAt, pickedAt);
    },
    narrowing: () => reduce !== null,
  };
}

export function createClickIntent<E>(d: ClickIntentDeps<E>) {
  const waits = clickWaits(d);
  const presses = pressTracker(d, waits.cancelEdit);

  function wantsEdit(c: RowClick): boolean {
    const selection = d.selection();
    return (
      plainClick(c) &&
      c.onTitle &&
      presses.still(c.at) &&
      !d.editing() &&
      selection.length === 1 &&
      selection[0] === d.taskOf(c.key)
    );
  }

  return {
    cancelEdit: waits.cancelEdit,
    press: presses.press,
    move: presses.move,
    release: presses.release,
    click(c: RowClick) {
      if (d.selecting()) return d.select(c.key, 'toggle', c.inputAt); // [UI-85] every tap, a quick second one included (review F6 of b0510f9); D96: the mode is on only where a press is a finger's
      if (c.detail > 1) return; // the second click of a double-click: the double-click decides
      if (d.phone()) return d.open(c.key, c.inputAt);
      waits.cancelEdit();
      if (wantsEdit(c)) waits.waitToEdit(c.key);
      waits.flushReduce();
      const selection = d.selection();
      if (plainClick(c) && selection.length > 1 && selection.includes(d.taskOf(c.key)))
        return waits.waitToNarrow(c.key, c.inputAt);
      d.select(c.key, c.shift ? 'extend' : c.toggle ? 'toggle' : 'replace', c.inputAt);
    },
    doubleClick(key: string, inputAt: number) {
      if (d.phone() || d.selecting()) return; // [UI-84] a tap has done it: a quick second tap does nothing more; [UI-85] in the mode each tap toggled (review F1 of da621b1)
      waits.cancelEdit();
      if (!waits.narrowing()) return d.open(key, inputAt);
      waits.cancelReduce();
      d.openPane();
    },
    dispose() {
      waits.cancelReduce();
      waits.cancelEdit();
      presses.release();
    },
  };
}
