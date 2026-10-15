// The screens in the list's place (ADR 112): the Trash and Help (ADR 033), and closing a screen,
// the view editor's included, back to the list or to Settings → Views ([UI-58]).
import { listTrash, type CoreContext } from '@cinnabar/core';
import { formatDeletedAt, moveCursor, reconcile, type HelpPageKey } from '@cinnabar/ui/logic';
import { computed } from 'vue';
import type { Runner } from '../runner';
import type { AppState } from './app-state';

export interface ScreenDeps {
  state: AppState;
  core: CoreContext;
  /** The clock's time zone: when a row was deleted, as the Trash shows it. */
  timeZone: string;
  post: Runner['post'];
  run: (id: string) => Promise<void>;
}

export function createScreens(d: ScreenDeps) {
  const { state } = d;

  /** What belongs to the list goes when a screen takes its place. */
  function leaveList() {
    state.picker = null;
    state.detailOpen = false;
    state.helpPane = null;
    state.editor = null;
    state.entry = null;
    state.editingId = null;
  }

  function closeScreen() {
    if (state.screen === 'editor' && state.editor?.returnTo === 'settings') { // [UI-58] back where Edit view… was chosen
      state.editor = null;
      state.settings.section = 'views';
      state.screen = 'settings';
      return;
    }
    state.screen = 'list';
    state.editor = null;
    state.trash.selected = null;
  }

  /**
   * [UI-63] Reloads the Trash. A selected row that went (restored or deleted forever) hands the
   * selection to the row that took its place, so R and ⌫ can go on down the list.
   */
  async function loadTrash() {
    const before = state.trash.items.map((i) => i.id);
    state.trash.items = await listTrash(d.core);
    state.trash.selected = state.screen === 'trash' ? reconcile(before, state.trash.items.map((i) => i.id), state.trash.selected) : null; // [UI-74]
  }

  async function openTrash() {
    leaveList();
    state.trash.selected = null;
    state.screen = 'trash';
    await loadTrash();
  }

  function openHelp(page?: HelpPageKey) {
    leaveList();
    if (page) state.helpPage = page;
    state.screen = 'help';
  }

  /** [CMD-32] [UI-74] ↑ ↓ in the Trash; the first key selects the first (or last) row. */
  function moveInTrash(delta: number) {
    state.trash.selected = moveCursor(state.trash.items.map((i) => i.id), state.trash.selected, delta);
  }

  const trashRows = computed(() => state.trash.items.map((i) => ({ id: i.id, title: i.title, subtasks: i.subtasks, when: formatDeletedAt(i.deletedAt, state.today, d.timeZone) })));

  /** The Trash's buttons and menu run the same commands as its keys, on the row they belong to. */
  const trashActions = {
    // A click that selects joins the queue (ADR 055); a button acts on its own row.
    select: (id: string) => d.post(() => (state.trash.selected = id), 'Select'),
    empty: () => d.run('trash.empty'),
  };

  return { leaveList, closeScreen, loadTrash, openTrash, openHelp, moveInTrash, trashRows, trashActions };
}
