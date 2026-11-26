// [UI-55] [UI-69] [UI-18] [UI-26] What a press and a click on a row of the task list mean, together: the click intent
// (`click-intent.ts`: select, wait for a second click, start a mouse's drag) and the press (`row-press.ts`: a swipe, a
// finger's lift, ADR 191), on the window's timers. The list binds them to its rows' events.
import { onBeforeUnmount } from 'vue';
import { createClickIntent } from './click-intent';
import { rightClickWhenReady, sendRightClick } from './long-press';
import { createRowPress, type PressHost, type RowPressDeps } from './row-press';
import { taskOfKey } from './rows';
import { windowTimers } from './timing';

type Intent = Parameters<typeof createClickIntent<PointerEvent>>[0];

export interface RowGestureDeps
  extends
    Pick<
      Intent,
      | 'waitMs'
      | 'selection'
      | 'editing'
      | 'menuOpen'
      | 'phone'
      | 'selecting'
      | 'select'
      | 'rename'
      | 'openPane'
      | 'open'
      | 'dragStart'
    >,
    Pick<RowPressDeps, 'finger' | 'swiped'> {
  /** [UI-50] [UI-83] B-149: a lifted row let go: resolves once that row is selected and, on the phone, painted so; then its menu opens. */
  beforeMenu: (key: string) => Promise<void> | undefined;
}

/** Where the gestures hear the window, their timers, a row's width, and how a row's menu is opened (a right-click on it). */
export interface GestureHost extends PressHost {
  rightClick: (target: EventTarget, x: number, y: number) => void;
}

/** The list's row gestures: `intent` for its clicks, `press` for its presses; `dispose` when the list goes. */
export function rowGestures(d: RowGestureDeps, host: GestureHost) {
  const intent = createClickIntent<PointerEvent>({ ...d, timers: host.timers, taskOf: taskOfKey });
  const menuLater = rightClickWhenReady(host.rightClick); // B-149: sent once the row is selected; a new press drops it
  const stopDropping = menuLater.listen(host.win);
  const press = createRowPress({
    ...d,
    ...host,
    intent,
    menu: (key, target, at) => menuLater.send(d.beforeMenu(key), target, at.x, at.y), // [UI-50] as a right-click, once the row is selected (B-149): the menu opens
    toggle: (key) => d.select(key, 'toggle'), // [UI-85] as a tap does
  });
  // the click waits ([UI-55], [UI-69]), the press and what it hears on the window
  return { intent, press, dispose: () => (press.dispose(), intent.dispose(), stopDropping()) };
}

/** The row gestures on the page: the window's events and timers, a row's width as drawn; ended when the list goes. */
export function useRowGestures(d: RowGestureDeps) {
  const g = rowGestures(d, {
    win: window,
    timers: windowTimers,
    widthOf: (e) => (e.currentTarget as HTMLElement).getBoundingClientRect().width,
    rightClick: sendRightClick,
  });
  onBeforeUnmount(g.dispose);
  return { intent: g.intent, press: g.press };
}
