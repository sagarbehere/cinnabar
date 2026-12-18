// [UI-83] [UI-84] [UI-87] ADR 172: the phone's stack of screens. Its base is the views screen or a view's list over
// it; a task's screen (the detail pane) and the screens in the list's place (Settings, Help, the Trash, the editor) go
// over that. The desktop has no stack: `phoneTop` is null there.
import { computed, watch } from 'vue';
import type { Arrangement, Pointer } from '../arrangement';
import type { Keyboard } from '../keyboard';
import type { Shown } from '../screen-keys';
import type { AppState } from './app-state';
import { createBack, type BackDeps } from './phone-history';
import { selectNothing } from './selection';

/** [UI-83] Whether the phone's views screen is on top, the list under it not shown: nothing of the list's acts then (review F1 of d8a7841). */
const viewsOnTop = (state: Pick<AppState, 'phone' | 'screen' | 'phoneBase'>, paneShown: () => boolean): boolean =>
  state.phone && state.screen === 'list' && state.phoneBase === 'views' && !paneShown();

/** [UI-83] What keys, commands and the focus act on (R-253): the views screen when it is on top, else the app's screen. */
export const shownScreen = (
  state: Pick<AppState, 'phone' | 'screen' | 'phoneBase'>,
  paneShown: () => boolean,
): Shown => (viewsOnTop(state, paneShown) ? 'views' : state.screen);

export function createPhoneStack(d: {
  state: AppState;
  toList: () => void;
  arrangement: Pick<Arrangement, 'follow'>;
  pointer: Pick<Pointer, 'follow'>;
  keyboard: Pick<Keyboard, 'follow'>;
  /** The side pane's owner (`panes.ts`, R-69): a task's, several, or Help's. */
  paneShown: () => boolean;
  /** [UI-87] What Back needs besides the stack (`phone-history.ts`). */
  back: Omit<BackDeps, 'state' | 'showViews'>;
}) {
  const { state } = d;

  /**
   * [UI-83] On the phone, back to the views screen, the stack's bottom: what was over it goes, and the list's selection
   * with it (as opening a view clears it), so no key or command acts on a list that isn't shown (review F1 of 31e10c6).
   */
  function showViews() {
    d.toList();
    selectNothing(state); // [UI-85] the selection mode ends here too
    Object.assign(state, { activeId: null, phoneBase: 'views' });
  }

  /** The one screen on top: one in the list's place, else the side pane's (a task's, several, Help's), else the base. */
  const phoneTop = computed((): 'views' | 'main' | 'detail' | null => {
    if (!state.phone) return null;
    if (viewsOnTop(state, d.paneShown)) return 'views';
    return state.screen === 'list' && d.paneShown() ? 'detail' : 'main';
  });

  // The list comes forward over the views screen whenever something of its own opens, whatever opened it (a command
  // from the views screen's Quick find: New task, Quick filter, Show tag…): the entry row, the quick filter, the row
  // editor. A view opened brings it forward too (`openView`), the same view again included. (Review F2 of f58b171.)
  watch(
    () => [state.entry, state.quick, state.editingId],
    ([entry, quick, editing]) => {
      if (entry || quick || editing) state.phoneBase = 'list';
    },
  );
  d.arrangement.follow((phone) => (state.phone = phone)); // a window resized, a phone turned
  d.pointer.follow((finger) => (state.finger = finger)); // R-316: an iPad's keyboard and trackpad attached or taken off
  d.keyboard.follow((up) => (state.keyboardUp = up)); // [UI-121] the on-screen keyboard up or down
  return { showViews, phoneTop, ...createBack({ ...d.back, state, showViews }) };
}
