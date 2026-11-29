// The screens in the list's place (ADR 112): the Trash and Help (ADR 033), and closing a screen,
// the view editor's included, back to the list or to Settings → Views ([UI-58]).
import { listTrash, type CoreContext, type TimeFormat } from '@cinnabar/core';
import {
  formatDeletedAt,
  HELP_SUBPAGES,
  moveCursor,
  offeredHelpPages,
  reconcile,
  shownHelpPage,
  type HelpPageKey,
  type HelpSubpage,
} from '@cinnabar/ui/logic';
import { computed, markRaw } from 'vue';
import { type Runner, type OnRefresh } from '../runner';
import type { AppState } from './app-state';
import { closeRowEditor } from './row-editor';

export interface ScreenDeps {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  post: Runner['post'];
  enqueue: Runner['enqueue'];
  /** [UI-50] [UI-83] B-149: once what the page shows now has been painted (`windowPainted`), before a row's menu opens over it. */
  painted: () => Promise<void>;
  /** [UI-98] B-125: the time format the Trash's "Today 14:05" is shown in. */
  timeFormat: () => TimeFormat;
  /** [UI-116] Inside a job: the diagnostic log as kept, read again as its Help page opens. */
  readDiagnostics: () => Promise<void>;
  /** [UI-116] Whether this device writes the diagnostic log, so Help offers its page. */
  diagnostics: boolean;
}

/** A click on a Trash row selects it; its buttons and menu, and Empty trash, are CommandButtons (ADR 132). */
function trashActionsOf(d: Pick<ScreenDeps, 'state' | 'post' | 'enqueue' | 'painted'>) {
  const { state } = d;
  return {
    // A click that selects joins the queue (ADR 055); a button acts on its own row.
    select: (id: string) => d.post(() => (state.trash.selected = id), 'Select'),
    /**
     * [UI-50] [UI-83] B-149: a long-press's row, selected before its menu opens; on the phone painted so first, so iOS's
     * back-swipe picture under the menu marks it, not the row selected before.
     */
    menuReady: async (id: string) => {
      await d.enqueue(async () => {
        if (state.trash.selected === id) return;
        state.trash.selected = id;
        if (state.phone) await d.painted();
      }, 'Select');
    },
  };
}

/** [UI-63] The Trash's screen: its rows, read when it opens and at every refresh, its cursor and its actions. */
function trashScreen(d: ScreenDeps, showScreen: (screen: 'trash') => void) {
  const { state } = d;
  /**
   * [UI-63] Reloads the Trash. A selected row that went (restored or deleted forever) hands the
   * selection to the row that took its place, so R and ⌫ can go on down the list.
   */
  async function loadTrash() {
    const before = state.trash.items.map((i) => i.id);
    state.trash.items = markRaw(await listTrash(d.core)); // B-87: raw (app-state.ts)
    state.trash.selected =
      state.screen === 'trash'
        ? reconcile(
            before,
            state.trash.items.map((i) => i.id),
            state.trash.selected,
          )
        : null; // [UI-74]
  }

  async function openTrash() {
    showScreen('trash');
    state.trash.selected = null;
    await loadTrash();
  }

  /** [CMD-32] [UI-74] ↑ ↓ in the Trash; the first key selects the first (or last) row. */
  function moveInTrash(delta: number) {
    state.trash.selected = moveCursor(
      state.trash.items.map((i) => i.id),
      state.trash.selected,
      delta,
    );
  }

  const trashRows = computed(() => {
    const zone = d.core.clock.timeZone; // the device's as it is now (ADR 073 decision 10), read once for the list
    return state.trash.items.map((i) => ({
      id: i.id,
      title: i.title,
      subtasks: i.subtasks,
      when: formatDeletedAt(i.deletedAt, state.today, zone, d.timeFormat()),
    }));
  });

  const trashActions = trashActionsOf(d);

  d.onRefresh('the Trash', loadTrash); // [UI-63]
  return { openTrash, moveInTrash, trashRows, trashActions };
}

/** [UI-60] Help's openers: a page, or a page under one ([UI-117]). */
function helpScreen(d: ScreenDeps, showScreen: (screen: 'help') => void) {
  const { state } = d;
  /** [UI-86] The pages Help offers here, worked out once: the opener and the screen read this one value. */
  const helpPages = computed(() => offeredHelpPages({ phone: state.phone, diagnostics: d.diagnostics }));
  /**
   * [UI-60] Help, on `page` or the page last shown; on the phone, at that page's screen when one is asked for, else on
   * its list of pages, the page last shown marked ([UI-87]). [UI-116] Diagnostics' log read again first, so the page
   * never shows "Nothing logged yet." before the log is read.
   */
  async function openHelp(page?: HelpPageKey) {
    const shown = shownHelpPage(page ?? state.helpPage, helpPages.value); // [UI-86] the page the screen shows, never one it doesn't
    if (shown === 'diagnostics') await d.readDiagnostics();
    showScreen('help');
    state.helpPage = shown;
    state.helpPhoneScreen = page === undefined ? 'pages' : 'page';
    state.helpSubpage = null;
  }

  /** [UI-117] A page under one of Help's (About's *Licence*), over that page, on the phone as on the desktop. */
  function openHelpSubpage(sub: HelpSubpage) {
    showScreen('help');
    state.helpPage = HELP_SUBPAGES[sub].under;
    state.helpPhoneScreen = 'subpage';
    state.helpSubpage = sub;
  }
  return { helpPages, openHelp, openHelpSubpage };
}

export function createScreens(d: ScreenDeps) {
  const { state } = d;

  /** What belongs to the list goes when a screen takes its place. */
  function leaveList() {
    state.picker = null;
    state.repeatBuilder = null; // [UI-102] in the picker's place
    state.detailOpen = false;
    state.helpPane = null;
    state.editor = null;
    state.entry = null;
    closeRowEditor(state);
  }

  /**
   * [CMD-51] A screen takes the list's place: everything that belongs to the list goes first, the same for
   * every screen (Q49, ADR 127). The one place a screen other than the list is shown.
   */
  function showScreen(screen: Exclude<AppState['screen'], 'list'>) {
    leaveList();
    state.screen = screen;
  }

  /** Back to the list from any screen, or the list started afresh (a tag's tasks): the one way back (ADR 127). */
  function toList() {
    leaveList();
    state.screen = 'list';
    state.trash.selected = null; // a Trash row clicked while an Esc was queued is selected after the Trash closed
  }

  /** Where closing the open screen goes, as a step to run once it has gone: [UI-58] back where Edit view… was chosen, else the list. */
  function afterClose(): () => void {
    if (state.screen !== 'editor' || state.editor?.returnTo !== 'settings') return () => undefined;
    return () => {
      state.settings.section = 'views';
      showScreen('settings');
    };
  }

  function closeScreen() {
    const then = afterClose();
    toList();
    then();
  }

  const { helpPages, openHelp, openHelpSubpage } = helpScreen(d, showScreen);
  const { openTrash, moveInTrash, trashRows, trashActions } = trashScreen(d, showScreen);
  return {
    showScreen,
    toList,
    afterClose,
    closeScreen,
    openTrash,
    helpPages,
    openHelp,
    openHelpSubpage,
    moveInTrash,
    trashRows,
    trashActions,
  };
}
