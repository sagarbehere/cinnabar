// [UI-83] [UI-84] [UI-87] ADR 172: the phone's stack of screens. Its base is the views screen or a view's list over
// it; a task's screen (the detail pane) and the screens in the list's place (Settings, Help, the Trash, the editor) go
// over that. The desktop has no stack: `phoneTop` is null there.
import { computed } from 'vue';
import type { Arrangement } from '../arrangement';
import type { AppState } from './app-state';

export function createPhoneStack(d: { state: AppState; toList: () => void; arrangement: Pick<Arrangement, 'follow'> }) {
  const { state } = d;

  /** [UI-83] On the phone, back to the views screen, the stack's bottom: what was over it goes. */
  function showViews() {
    d.toList();
    state.phoneBase = 'views';
  }

  /** The one screen on top: one in the list's place, else a task's (the detail pane), else the base. */
  const phoneTop = computed((): 'views' | 'main' | 'detail' | null => {
    if (!state.phone) return null;
    if (state.screen !== 'list') return 'main';
    if (state.detailOpen) return 'detail';
    return state.phoneBase === 'views' ? 'views' : 'main';
  });

  d.arrangement.follow((phone) => (state.phone = phone)); // a window resized, a phone turned
  return { showViews, phoneTop };
}
