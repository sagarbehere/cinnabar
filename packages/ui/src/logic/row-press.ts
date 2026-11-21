// [UI-18] [UI-26] A press on a row of the task list. A mouse's, on the desktop, may become a drag (`click-intent.ts`
// decides); in the phone's arrangement a press may become a swipe (`swipe.ts`), drawn across as it goes, except in the
// selection mode ([UI-85]). ADR 191: a finger's, on the phone and wherever the main pointer is a finger, held still
// lifts the row (`holdToLift`); moved then, it drags as the mouse's does; let go, it opens the row's menu (in the
// selection mode, it is a tap). The window's moves are watched until the press ends.
import { onBeforeUnmount, shallowRef } from 'vue';
import { holdToLift, type Press } from './long-press';
import { rowSwipe, type SwipeWay } from './swipe';
import { windowTimers, type Point } from './timing';
import { liftClickSwallower, type LiftHost } from './lift-click';
import { byMouse, ownPointer } from './press-kind';

export interface RowPressDeps {
  /** The list's press tracker (`createClickIntent`): a press that may become a drag. */
  intent: {
    press: (id: string | null, at: Point) => boolean;
    move: (at: Point, e: PointerEvent) => boolean;
    release: () => void;
  };
  phone: () => boolean;
  /** [UI-32] Whether the main pointer is a finger: a finger's press on a row then lifts it, as on the phone (ADR 191). */
  finger: () => boolean;
  selecting: () => boolean;
  /** [UI-50] Whether the row's menu is open (a long-press opened it): the press then swipes nothing. */
  menuOpen: () => boolean;
  /** A swipe let go far enough, on a row's key. */
  swiped: (key: string, way: SwipeWay) => void;
  /** [UI-50] A lifted row let go without moving: its menu, for the row's key, at the press's point on the element pressed. */
  menu: (key: string, target: EventTarget, at: Point) => void;
  /** [UI-85] The same in the selection mode: the row added or taken out, as a tap does. */
  toggle: (key: string) => void;
}

/** Where the press's moves are heard (the window), its timers, and a row's width (its box's). */
export interface PressHost extends LiftHost {
  widthOf: (e: PointerEvent) => number;
}

const at = (e: PointerEvent): Point => ({ x: e.clientX, y: e.clientY });

/** A press on the phone; `inert` in the selection mode, where a swipe neither moves the row nor does anything, and its lift is still no tap. */
type Swiping = { key: string; tracker: ReturnType<typeof rowSwipe>; inert: boolean };
/** A finger's press that may lift its row (ADR 191), and what its lift acts on. */
type Hold = { key: string; target: EventTarget; at: Point; stage: ReturnType<typeof holdToLift> };

/** Whether a press lifts its row: a finger's (or a pen's) primary press, on the phone or under a finger (D96: a mouse's drags at once). */
const liftsFor =
  (d: Pick<RowPressDeps, 'phone' | 'finger'>) => (e: Pick<PointerEvent, 'pointerType' | 'isPrimary' | 'button'>) =>
    (d.phone() || d.finger()) && !byMouse(e) && e.isPrimary && e.button === 0;

/** R-316, D96: a mouse's or a trackpad's press on the desktop drags at once (on an iPad too), away from the row's controls; another's scrolls (`touch-action`). */
const mayDrag = (e: PointerEvent) =>
  e.button === 0 && byMouse(e) && !(e.target as HTMLElement).closest('button, input, [role=checkbox]');

/**
 * What a press's lift does: a lifted row let go opens its menu, or in the selection mode is a tap ([UI-85]); a swipe far
 * enough runs its way. Whether the lift's click is no tap (the lift's own, or a swipe's) is `swallow`'s to know.
 */
function liftOutcome(d: RowPressDeps, swallow: { start: () => void }, raised: Hold | null, done: Swiping | null) {
  if (raised) {
    swallow.start();
    if (d.selecting()) d.toggle(raised.key);
    else d.menu(raised.key, raised.target, raised.at);
    return;
  }
  if (!done) return;
  if (done.tracker.swiping()) swallow.start();
  const way = done.tracker.end();
  if (way && !done.inert) d.swiped(done.key, way);
}

/**
 * ADR 191: the row a lifted press holds, through the drag it may become, until its own pointer lets go or is cancelled.
 * The list keeps it drawn (WebKit sends a touch whose element goes no more moves), and its touch's moves are kept from
 * iOS's scroll (decision 4: `touch-action` set after the press began can't): `touchMove`, bound on the list from the
 * start, so the browser knows the moves can be stopped.
 */
function rowUnderFinger(win: LiftHost['win']) {
  const key = shallowRef<string | null>(null);
  const by = ownPointer();
  const letGo = (e: Event) => void (by.owns(e) && end());
  function end() {
    key.value = null;
    by.forget();
    win.removeEventListener('pointerup', letGo);
    win.removeEventListener('pointercancel', letGo);
  }
  return {
    key,
    hold(row: string, pressed: PointerEvent) {
      key.value = row;
      by.hold(pressed);
      win.addEventListener('pointerup', letGo);
      win.addEventListener('pointercancel', letGo);
    },
    end,
    touchMove: (e: Event) => void (key.value !== null && e.cancelable && e.preventDefault()),
  };
}

/** ADR 191: a finger's press held from its point, lifting at `lifted` (null: nothing pressed to send a menu to). */
function holdFrom(
  timers: LiftHost['timers'],
  e: PointerEvent,
  key: string,
  lifted: (from: Point) => void,
): Hold | null {
  if (!e.target) return null;
  const from = { key, target: e.target, at: at(e) };
  return { ...from, stage: holdToLift(timers, from.at, () => lifted(from.at)) };
}

/** How far a swipe draws its row across now (null: none, or inert in the selection mode). */
function swipeAt(s: Swiping, to: Point, menuOpen: boolean) {
  const offset = s.tracker.move(to, menuOpen);
  return offset === null || s.inert ? null : { key: s.key, offset };
}

/**
 * What a press starts: on the phone a swipe (null for a press that isn't a primary one: false); elsewhere the click
 * intent's mark of where it went down ([UI-69]: a click there may open the row editor), a mouse's that may drag; a
 * finger's drags only once lifted (null), and another's that can't drag is nothing to follow (false).
 */
function startPress(
  d: RowPressDeps & PressHost,
  e: PointerEvent,
  row: { key: string; id: string },
  finger: boolean,
): Swiping | null | false {
  if (d.phone())
    return e.isPrimary && e.button === 0
      ? { key: row.key, tracker: rowSwipe(at(e), d.widthOf(e)), inert: d.selecting() }
      : false;
  const draggable = !finger && mayDrag(e);
  return d.intent.press(draggable ? row.id : null, at(e)) || finger ? null : false;
}

/**
 * A press's moves, lift and cancel on the window (R-205: a touch scroll ends the press in pointercancel), heard from the
 * press's own pointer only: R-351 (B-92's class), another's move, lift or cancel (WebKit's mouse after a tap) is no part of
 * this press. `hold` starts hearing them from a press's pointer, `forget` stops.
 */
function pressListeners(
  win: LiftHost['win'],
  on: Record<'pointermove' | 'pointerup' | 'pointercancel', (e: Event) => void>,
) {
  const pointer = ownPointer();
  const each = Object.entries(on).map(([type, fn]) => [type, (e: Event) => void (pointer.owns(e) && fn(e))] as const);
  return {
    hold: (e: PointerEvent) => {
      pointer.hold(e);
      each.forEach(([type, fn]) => win.addEventListener(type, fn));
    },
    forget: () => {
      pointer.forget();
      each.forEach(([type, fn]) => win.removeEventListener(type, fn));
    },
  };
}

export function createRowPress(d: RowPressDeps & PressHost) {
  /** The row drawn across by a swipe, and how far. */
  const swipe = shallowRef<{ key: string; offset: number } | null>(null);
  /** [UI-26] ADR 191: the row a finger has lifted, drawn raised until it drags or is let go. */
  const lifted = shallowRef<string | null>(null);
  const finger = rowUnderFinger(d.win);
  let swiping: Swiping | null = null;
  let hold: Hold | null = null;
  const swallow = liftClickSwallower(d);
  const lifts = liftsFor(d);
  const listeners = pressListeners(d.win, { pointermove: move, pointerup: up, pointercancel: release });

  /** A primary press on a row: on the desktop a mouse's away from its controls; on the phone, or a finger's, anywhere on it. */
  function down(e: PointerEvent, key: string, id: string) {
    const finger = lifts(e);
    const started = startPress(d, e, { key, id }, finger);
    if (started === false) return;
    swiping = started;
    if (finger) hold = holdFrom(d.timers, e, key, (from) => lift(e, key, id, from));
    listeners.hold(e);
  }
  /** ADR 191: held still, the row lifts: the press is no swipe now, and moved past DRAG_START_PX it drags. */
  function lift(pressed: PointerEvent, key: string, id: string, from: Point) {
    swiping = null;
    lifted.value = key;
    finger.hold(key, pressed);
    d.intent.press(id, from);
  }
  function move(e: Event) {
    const p = e as PointerEvent;
    hold?.stage.move(at(p));
    if (!swiping) {
      if (d.intent.move(at(p), p)) release(); // the drag has it now (`drag-pointer.ts`); `finger` stays to its end
      return;
    }
    swipe.value = swipeAt(swiping, at(p), d.menuOpen());
  }
  function up() {
    const done = swiping;
    const raised = hold?.stage.isLifted() ? hold : null;
    release();
    liftOutcome(d, swallow, raised, done);
  }
  /** The press ends, or a drag takes it: no swipe and no lift from it now (a lift's outcome is `up`'s). */
  function release() {
    swiping = null;
    swipe.value = null;
    hold?.stage.end();
    hold = null;
    lifted.value = null;
    d.intent.release();
    listeners.forget();
  }

  /** [UI-50] A press on a task row that lifts it, and opens the menu on its lift: the menu's own long-press leaves it alone (`ContextMenu`'s `holdsOwn`). */
  const holdsOwn = (e: Press) =>
    lifts(e) && (e.target as Partial<Element> | null)?.closest?.('[role=treeitem]') != null;
  return {
    down,
    swipe,
    lifted,
    underFinger: finger.key,
    touchMove: finger.touchMove,
    holdsOwn,
    dispose: () => (release(), finger.end(), swallow.stop()),
  };
}

/** The list's row press, on the window: ended when the list goes. */
export function useRowPress(d: RowPressDeps) {
  const press = createRowPress({
    ...d,
    win: window,
    timers: windowTimers,
    widthOf: (e) => (e.currentTarget as HTMLElement).getBoundingClientRect().width,
  });
  onBeforeUnmount(press.dispose);
  return press;
}

/** ADR 191: the rows a virtual list draws (indexes, in order), with the row a finger holds kept among them (-1: none held). */
export function withKept(indexes: number[], kept: number): number[] {
  return kept < 0 || indexes.includes(kept) ? indexes : [...indexes, kept].sort((a, b) => a - b);
}
