// [UI-18] [UI-19] A drag's pointer, once a row's press has become a drag (`row-press.ts`, `click-intent.ts`): the window's
// moves until the lift drops it or a pointercancel ends it, the list scrolled at its edges meanwhile (`edge-scroll.ts`,
// ADR 191), and the lift's click swallowed (R-326). What a move or a drop does is the app's (its store's `dragOver`, `endDrag`).
import { onBeforeUnmount } from 'vue';
import { liftClickSwallower, type LiftHost } from './lift-click';
import { windowTimers } from './timing';
import { ownPointer } from './press-kind';
import { edgeScroll, type EdgeScrollDeps, type Frames } from './edge-scroll';

export interface DragPointerDeps {
  /** Each move of the pointer, the press's own first. */
  moved: (e: PointerEvent) => void;
  /** The drag ends: dropped at the lift, or not (a pointercancel, Esc). */
  ended: (drop: boolean) => Promise<void>;
  /** A failure of `ended`: reported, since nothing awaits a DOM listener (R-121). */
  failed: (error: unknown) => void;
  /** Whether a drag is under way (the page's `dragging` class: its cursor, no text selected). */
  dragging: (on: boolean) => void;
  /** [UI-18] ADR 191: the list a drag scrolls at its edges. */
  list: Pick<EdgeScrollDeps, 'box' | 'scrollBy'>;
  frames: Frames;
}

export function createDragPointer(d: DragPointerDeps & LiftHost) {
  const swallow = liftClickSwallower(d);
  /** The pointer's last move: the list scrolled under it moves the drag again there. */
  let last: PointerEvent | null = null;
  const edge = edgeScroll({ ...d.list, frames: d.frames, moved: () => last && d.moved(last) });
  /** R-357: the pointer that started the drag; another's move, lift or cancel (WebKit's mouse while a finger drags) is no part of it. */
  const pointer = ownPointer();
  const move = (e: Event) => {
    if (!pointer.owns(e)) return;
    last = e as PointerEvent;
    d.moved(last);
    edge.follow({ x: last.clientX, y: last.clientY });
  };
  const drop = (e: Event) => (pointer.owns(e) ? end(true) : undefined); // `end` reports its own failure (`failed`)
  const cancel = (e: Event) => (pointer.owns(e) ? end(false) : undefined);

  function start(e: PointerEvent) {
    pointer.hold(e);
    d.win.addEventListener('pointermove', move);
    d.win.addEventListener('pointerup', drop);
    d.win.addEventListener('pointercancel', cancel);
    d.dragging(true);
    move(e);
  }
  /** The drag's end, by the pointer or a key: the pointerup that drops it would also click what's under it (a sidebar view). */
  function end(dropped: boolean): Promise<void> {
    unlisten();
    d.dragging(false);
    swallow.start();
    return d.ended(dropped).catch(d.failed);
  }
  function unlisten() {
    edge.stop();
    last = null;
    pointer.forget();
    d.win.removeEventListener('pointermove', move);
    d.win.removeEventListener('pointerup', drop);
    d.win.removeEventListener('pointercancel', cancel);
  }
  return { start, end, dispose: () => (unlisten(), swallow.stop()) };
}

/** The app's drag pointer, on the window and the page's body: let go when the app goes. */
export function useDragPointer(d: Omit<DragPointerDeps, 'dragging' | 'frames'>) {
  const frames = {
    next: (run: () => void) => requestAnimationFrame(run),
    cancel: (h: unknown) => cancelAnimationFrame(h as number),
  };
  const pointer = createDragPointer({
    ...d,
    win: window,
    timers: windowTimers,
    frames,
    dragging: (on) => document.body.classList.toggle('dragging', on),
  });
  onBeforeUnmount(pointer.dispose);
  return pointer;
}
