// [UI-90] ADR 175 decisions 2 and 3: the store hears the page hidden and shown (`page-life`). Hidden: every field's
// draft is saved as a blur saves it, and text that saves only at its end (a new task's title, an open row edit) is kept
// on this device; shown: the page still holds it, so the kept copy is forgotten; at the next start it comes back where
// it was, unless core says it may not (`takeKeptTyping`).
import { keepTyping, takeKeptTyping, type CoreContext, type EntryPlace, type KeptTyping } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import { saveOpenDrafts, typedIn } from '@cinnabar/ui/logic';
import type { AppState } from './app-state';
import type { Runner } from '../runner';

/** [UI-90] What comes back of a kept entry row: its text, the task Tab nests it under ([CMD-27], B-170), its group ([VIEW-18], B-166). */
export interface KeptEntry {
  text: string;
  previous?: string;
  group?: string;
}

/** [UI-90] What an entry row keeps besides its text and place: the task Tab nests under, its group; each only when it has one. */
const keptOf = (e: { previous?: string; group?: string }) => ({
  ...(e.previous ? { previous: e.previous } : {}),
  ...(e.group !== undefined ? { group: e.group } : {}),
});

export interface TypingDeps {
  state: AppState;
  core: CoreContext;
  localState: LocalState;
  post: Runner['post'];
  openView: (id: string) => Promise<void>;
  /** Reopens the entry under `parent` at `place`, with what was kept of it: its text, the task Tab nests under (`reopenEntry`). */
  reopenEntry: (parent: string | null, place: EntryPlace, kept: KeptEntry) => Promise<void>;
  /** This window, the app's windows open now, and one job at a time among them (`PageLife`): each keeps its own text. */
  windows: { id: string; open: () => Promise<ReadonlySet<string>> };
  selectNow: (id: string, how: 'replace') => void;
  /** Whether the open view's list shows the task. */
  shown: (id: string) => boolean;
  loadRows: (ids: readonly string[]) => Promise<void>;
  startRename: (id: string, text: string) => Promise<void>;
}

export function createTyping(d: TypingDeps) {
  const { state } = d;
  const now = () => d.core.clock.now();

  /** What is typed now in a field that saves at its end, where it belongs: the row edit's first, as it is on top. */
  function typedNow(at: string): KeptTyping | null {
    const where = { window: d.windows.id, view: state.viewId, at };
    const rename = typedIn('rename');
    if (state.editingId && rename) return { kind: 'rename', ...where, task: state.editingId, text: rename };
    const entry = typedIn('entry');
    const e = state.entry;
    return e && entry.trim()
      ? { kind: 'entry', ...where, parent: e.parent, place: e.place, text: entry, ...keptOf(e) }
      : null;
  }

  /** [UI-90] Brings back what was kept when the app was last hidden, where it was, once: the view, then the entry or the row editor. */
  async function restore() {
    const open = await d.windows.open();
    const kept = await takeKeptTyping(d.core, d.localState, {
      now: now(),
      viewExists: (id) => state.views.some((v) => v.id === id),
      alive: (w) => open.has(w),
    });
    if (!kept) return;
    await d.openView(kept.view);
    if (kept.kind === 'entry') {
      // D85: where it was; the task it followed gone from the view, at the end of its parent's; its parent gone, at the view's level ([CMD-29]: the end of the list, or of the parent the view's rules give)
      const back = { text: kept.text, ...keptOf(kept) };
      if (kept.parent !== null && !d.shown(kept.parent)) await d.reopenEntry(null, 'last', back);
      else
        await d.reopenEntry(
          kept.parent,
          typeof kept.place === 'object' && !d.shown(kept.place.after) ? 'last' : kept.place,
          back,
        );
    } else if (d.shown(kept.task)) {
      // in its view's list: a task the view no longer shows has no row to edit ([UI-90])
      await d.loadRows([kept.task]); // its own fields, which the editor tints ([UI-70])
      d.selectNow(kept.task, 'replace');
      await d.startRename(kept.task, kept.text);
    }
  }

  return {
    /** The page hidden: what it holds of each field, saved or kept now, as the app may be ended without another word. */
    pageHidden: () => {
      saveOpenDrafts();
      const typed = typedNow(now()); // read now: by its turn in the queue the fields may have moved on
      d.post(() => keepTyping(d.localState, d.windows.id, typed), 'Keep what is typed');
    },
    /** The page shown again: it still holds what is typed, so nothing kept is left to bring back later. */
    pageShown: () => d.post(() => keepTyping(d.localState, d.windows.id, null), 'Forget what was kept'),
    restore: () => d.post(restore, 'Bring back what was typed'),
  };
}
