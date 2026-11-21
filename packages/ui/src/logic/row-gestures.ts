// [UI-55] [UI-69] [UI-18] [UI-26] What a press and a click on a row of the task list mean, together: the click intent
// (`click-intent.ts`: select, wait for a second click, start a mouse's drag) and the press (`row-press.ts`: a swipe, a
// finger's lift, ADR 191), on the window's timers. The list binds them to its rows' events.
import { onBeforeUnmount } from 'vue';
import { createClickIntent } from './click-intent';
import { rightClickWhenReady } from './long-press';
import { useRowPress, type RowPressDeps } from './row-press';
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

/** The list's row gestures: `intent` for its clicks, `press` for its presses; ended when the list goes. */
export function useRowGestures(d: RowGestureDeps) {
  const intent = createClickIntent<PointerEvent>({ ...d, timers: windowTimers, taskOf: taskOfKey });
  const menuLater = rightClickWhenReady(); // B-149: sent once the row is selected; a new press drops it
  const stopDropping = menuLater.listen(window);
  const press = useRowPress({
    ...d,
    intent,
    menu: (key, target, at) => menuLater.send(d.beforeMenu(key), target, at.x, at.y), // [UI-50] as a right-click, once the row is selected (B-149): the menu opens
    toggle: (key) => d.select(key, 'toggle'), // [UI-85] as a tap does
  });
  onBeforeUnmount(() => (intent.dispose(), stopDropping())); // the click waits ([UI-55], [UI-69])
  return { intent, press };
}
