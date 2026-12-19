// [UI-87] ADR 172 decision 3, D67: Back, one action, and the history entries that let the system's gestures reach it.
// The entries are counted from what is open (`backDepth`), never pushed by what opens it, and one owner keeps the
// browser's history at that count (`syncHistory`), so every way of opening and closing keeps them right.
import { watch } from 'vue';
import { closeInnermost } from '../escape';
import type { Runner } from '../runner';
import type { LeaveTo } from '../screen-keys';
import type { AppState } from './app-state';
import { innermost, OVERLAYS, SCREEN_OVERLAY } from './overlays';
import {
  helpScreensUnder,
  helpScreenUnder,
  settingsScreensUnder,
  settingsScreenUnder,
  type SettingsSection,
} from '@cinnabar/ui/logic';

/** The browser's history as the store sees it (`history.ts`): the store reads no `window`. */
export interface HistoryHost {
  /** [UI-124] The page's address as it was opened (in a browser, a task's web address may be it). */
  address: () => string;
  /** [UI-124] Shows the list's address, `/`, in place of the one opened, adding no entry (its query and fragment kept). */
  showRoot: () => void;
  /** How deep the current entry is among the app's own (0: none of them). */
  depth: () => number;
  /** Adds an entry over the current one, `depth` deep, dropping any ahead of it. */
  push: (depth: number) => void;
  /** Moves `delta` entries (negative: back); the browser answers later, through `onPop`. */
  go: (delta: number) => void;
  /** Calls `listener` with the new entry's depth whenever the browser moved: by `go`, a swipe, its buttons. */
  onPop: (listener: (depth: number) => void) => void;
}

/** [UI-87] How many things Back closes one by one, from what is open: none on the desktop, nor on the views screen with nothing open (D67). */
function backDepth(s: AppState): number {
  if (!s.phone) return 0;
  const open = OVERLAYS.filter((o) => o.isOpen(s)).length;
  const over = settingsScreensUnder(s.settings.phoneScreen); // [UI-87] D74: a section over the sections, a list's item over that
  const settingsUnder = s.screen === 'editor' && s.editor?.returnTo === 'settings' ? 1 + over : 0; // [UI-58] Back from it shows Settings → Views, as it was left
  const settingsShown = s.screen === 'settings' ? over : 0;
  // [UI-87] a page over Help's list of pages; [UI-117] a page under it (About's Licence) over that
  const helpShown = s.screen === 'help' ? helpScreensUnder(s.helpPhoneScreen) : 0;
  return (s.phoneBase === 'list' ? 1 : 0) + open + settingsUnder + settingsShown + helpShown + (s.menu ? 1 : 0);
}

/**
 * [UI-87] R-293: what an open menu stands on, as a key: the task's screen and its task, the view's list and its view,
 * the views screen or the sidebar, the Trash. When it changes while the menu is open, the menu goes (`createBack`).
 */
function menuSurface(s: AppState, menu: NonNullable<AppState['menu']>, taskShown: boolean): string | null {
  const list = s.screen === 'list' && (!s.phone || s.phoneBase === 'list') ? `list ${s.viewId}` : null;
  switch (menu) {
    case 'task':
      return taskShown ? `task ${s.selection.join()}` : null;
    case 'list':
    case 'row':
      return list; // a row's menu acts on the tasks selected ([UI-85]), not the row pressed: a task of them gone leaves it on the rest
    case 'view':
      return !s.phone ? 'sidebar' : s.phoneBase === 'views' ? 'views' : null;
    case 'trash':
      return s.screen === 'trash' ? 'trash' : null;
    default:
      return menu satisfies never; // a new menu doesn't compile until it says what it stands on
  }
}

export interface BackDeps {
  state: AppState;
  host: HistoryHost;
  post: Runner['post'];
  closeScreen: () => void;
  /** Where closing the open screen goes, once it has gone (`screens.ts`). */
  afterClose: () => () => void;
  /** [UI-67] Leaves the view editor, asking first when it has changes. */
  leaveEditor: (go: LeaveTo) => Promise<void> | void;
  showViews: () => void;
  /** Whether a task's screen is shown (the side pane's owner, `panes.ts`, says): its "⋯" menu stands on it. */
  taskShown: () => boolean;
}

/**
 * [UI-87] D67: keeps the browser's entries at what is open (`want`, counted by `backDepth`), and turns the person's own
 * moves through them (a swipe, the browser's buttons) into Back, once per entry gone back over, or a forward, in the queue.
 */
function followHistory(d: {
  host: HistoryHost;
  post: Runner['post'];
  want: () => number;
  back: () => Promise<void> | void;
  forward: () => Promise<void> | void;
  /** An entry pushed for something opened: what a forward could bring back is gone, as a browser's forward entries are. */
  pushed: () => void;
}) {
  let entries = d.host.depth(); // a reload keeps the browser's entries: start from where it is
  let waiting = false; // a `go` the browser hasn't answered yet
  let owed = 0; // backs the person made (a swipe, the browser's button) not yet run

  /** Brings the browser's entries to what is open: one pushed for each thing opened, gone back over for each closed another way. */
  function syncHistory() {
    if (waiting || owed > 0) return;
    const want = d.want();
    if (entries < want) d.pushed();
    while (entries < want) d.host.push(++entries);
    if (want < entries) {
      waiting = true;
      d.host.go(want - entries);
    }
  }

  d.host.onPop((depth) => {
    const went = entries - depth;
    entries = depth;
    if (waiting || went === 0) {
      // our own `go` answered: what is open decides again
      waiting = false;
      return syncHistory();
    }
    if (went < 0) {
      // the browser went forward: one step at most is taken, the rest undone once it has run
      owed++;
      return d.post(async () => {
        try {
          await d.forward();
        } finally {
          owed--; // only now: what it reopens may pass through other states first (Settings opening on a section)
          syncHistory();
        }
      }, 'Forward');
    }
    owed += went;
    for (let i = 0; i < went; i++) {
      d.post(async () => {
        owed--;
        try {
          await d.back();
        } finally {
          syncHistory(); // also when Back failed: its error is the queue's to report (review F4 of bd4ca3e)
        }
      }, 'Back');
    }
  });
  watch(d.want, syncHistory);
  syncHistory();
  /** Whether an entry of the app's is there to go back over, the browser not still answering a `go`. */
  return { canGoBack: () => entries > 0 && !waiting };
}

/**
 * [UI-87] A screen a forward brings back, opened as it opens: Settings on a section, which reads what it shows (the
 * notifications' permission, the tags), the Trash reading its rows, Help on its page. Built after Back: connected (ADR 159).
 */
export type Reopen = (screen: 'settings' | 'trash' | 'help', section?: SettingsSection) => Promise<void> | void;

/**
 * [UI-87] What a forward (iOS's swipe from the right edge, the browser's forward) brings back: what the person's Backs
 * closed, newest last, each with what was open just after it (`openKey`), so a forward finding anything else open (opened,
 * closed or changed since) undoes itself and forgets the rest, as a browser's forward entries go (the owner, 2026-11-23).
 */
function forwardMemory(state: AppState, reopen: () => Reopen) {
  const ahead: { left: string; restore: (() => Promise<void> | void) | null }[] = [];
  /** What is open, as Back and forward see it. */
  const openKey = () =>
    JSON.stringify([
      state.phoneBase,
      state.viewId,
      state.screen,
      state.settings.section,
      state.settings.phoneScreen,
      state.helpPage,
      state.helpPhoneScreen,
      state.helpSubpage,
      state.selection,
      state.menu,
      OVERLAYS.filter((o) => o.isOpen(state)).map((o) => o.name),
    ]);

  /**
   * How a forward brings back what Back is about to close: a Settings screen, a task's screen, Help, the Trash, a view's
   * list; null for what it never does (a menu, the view editor, whose Back may have discarded or asked, a question, a
   * picker, a field, the selection mode).
   */
  function reopener(): (() => Promise<void> | void) | null {
    if (state.menu) return null;
    const open = innermost(state);
    const { settings } = state;
    const shown = settings.phoneScreen;
    const screen = state.screen;
    if (open === SCREEN_OVERLAY) {
      if (screen === 'trash') return () => reopen()(screen);
      if (screen === 'help') {
        const [page, shownHelp, sub] = [state.helpPage, state.helpPhoneScreen, state.helpSubpage];
        return async () => {
          await reopen()('help');
          // its list of pages, the page, or a page under it, as it was left
          [state.helpPage, state.helpPhoneScreen, state.helpSubpage] = [page, shownHelp, sub];
        };
      }
      if (screen !== 'settings') return null; // the view editor
      const { section } = settings; // the one it was on, closed from its sections too: a forward goes on into it
      return async () => {
        await reopen()('settings', section);
        settings.phoneScreen = shown; // its sections, a section, or an item's panel over the section opened afresh
      };
    }
    if (open?.name === 'detail pane') return () => void (state.detailOpen = true); // the task is still the one selected: `openKey`
    if (open?.name === "Help's pane") {
      const pane = state.helpPane;
      return () => void (state.helpPane = pane);
    }
    return !open && state.phoneBase === 'list' ? () => void (state.phoneBase = 'list') : null;
  }

  return {
    /** Runs a Back, remembering what it closed. */
    async after(back: () => Promise<void> | void): Promise<void> {
      const restore = reopener();
      await back();
      ahead.push({ left: openKey(), restore });
    },
    /**
     * A forward: what the last Back closed, as it was, while nothing changed since; else, on the views screen with nothing
     * open, the list of the view it shows as open (after Show views too, which isn't a Back); else nothing (undone).
     */
    async forward(): Promise<void> {
      const next = ahead.pop();
      if (next?.restore && next.left === openKey()) return next.restore();
      ahead.length = 0;
      if (state.phone && state.phoneBase === 'views' && backDepth(state) === 0) state.phoneBase = 'list';
    },
    forget: () => void (ahead.length = 0),
  };
}

export function createBack(d: BackDeps) {
  const { state } = d;
  let reopen: Reopen | undefined;
  const memory = forwardMemory(state, () => {
    if (!reopen) throw new Error('A forward ran before the store was built.');
    return reopen;
  });

  /**
   * [UI-87] Back, at its turn: the "⋯" menu, else the innermost thing open in Esc's order ([CMD-28]), the view editor
   * asking first when it has changes ([UI-67]), Settings and Help one of their screens at a time; with nothing open, a view's
   * list goes back to the views screen.
   */
  function backOnce(): Promise<void> | void {
    if (state.menu) return void (state.menu = null);
    const open = innermost(state);
    if (open === SCREEN_OVERLAY && state.screen === 'editor') return d.leaveEditor(d.afterClose());
    const { settings } = state;
    const under = settingsScreenUnder(settings.phoneScreen);
    if (open === SCREEN_OVERLAY && state.screen === 'settings' && under) return void (settings.phoneScreen = under);
    const helpUnder = helpScreenUnder(state.helpPhoneScreen);
    // a screen under the top is never a page under a page, so the one shown goes ([UI-117] back to About)
    if (open === SCREEN_OVERLAY && state.screen === 'help' && helpUnder)
      return void ([state.helpPhoneScreen, state.helpSubpage] = [helpUnder, null]);
    if (open) return closeInnermost(state, d.closeScreen);
    if (state.phoneBase === 'list') d.showViews();
  }
  const back = () => memory.after(backOnce);

  const history = followHistory({
    host: d.host,
    post: d.post,
    want: () => backDepth(state),
    back,
    forward: memory.forward,
    pushed: memory.forget,
  });
  // [UI-87] a menu's surface gone or become another while it was open (a sync removed the task or the view, the pane
  // closed or became another): the menu goes with it, whatever its component said or didn't as it went (review F1 of
  // bd4ca3e, F8 of 0e36e30, R-293). ContextMenu's own report on unmount stays, for its key layer.
  watch(
    () => (state.menu ? ([state.menu, menuSurface(state, state.menu, d.taskShown())] as const) : null),
    (now, before) => {
      if (now && before && now[0] === before[0] && now[1] !== before[1]) state.menu = null;
    },
  );
  /** "‹" (`app.back`): back in the history, so it and the system's gestures are one path; with no entry of the app's to go back over, Back itself. */
  const goBack = (): Promise<void> | void => (history.canGoBack() ? d.host.go(-1) : back());

  /** [UI-87] D67, B-67: a menu opened or closed by its component; Back closes it through `state.menu`. */
  function menuShown(menu: NonNullable<AppState['menu']>, open: boolean) {
    state.menu = open ? menu : state.menu === menu ? null : state.menu;
    if (!open && menu === 'view') [state.menuView, state.menuGroup] = [null, null]; // [UI-83] [UI-114] the next is for what is pressed then
  }

  /** ADR 159: Settings, the Trash and Help, once they are built: what a forward reopens them with. */
  const connectReopen = (r: Reopen) => void (reopen = r);
  return { goBack, menuShown, connectReopen };
}
