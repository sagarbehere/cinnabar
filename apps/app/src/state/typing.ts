// [UI-90] ADR 175 decisions 2 and 3: the store hears the page hidden and shown (`page-life`). Hidden: every field's
// draft is saved as a blur saves it, and text that saves only at its end (a new task's title, an open row edit) is kept
// on this device; shown: the page still holds it, so the kept copy is forgotten; at the next start it comes back where
// it was, unless core says it may not (`takeKeptTyping`).
import { keepTyping, takeKeptTyping, type CoreContext, type KeptTyping } from '@cinnabar/core';
import type { LocalState } from '@cinnabar/storage/adapter';
import { saveOpenDrafts, typedIn } from '@cinnabar/ui/logic';
import type { AppState } from './app-state';

export interface TypingDeps {
  state: AppState;
  core: CoreContext;
  localState: LocalState;
  post: (job: () => unknown, name?: string) => void;
  openView: (id: string) => Promise<void>;
  startEntry: (kind: 'task' | 'subtask', selection: readonly string[], text: string) => Promise<void>;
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
    const rename = typedIn('rename');
    if (state.editingId && rename) return { kind: 'rename', view: state.viewId, task: state.editingId, text: rename, at };
    const entry = typedIn('entry');
    return state.entry && entry.trim() ? { kind: 'entry', view: state.viewId, parent: state.entry.parent, text: entry, at } : null;
  }

  /** [UI-90] Brings back what was kept when the app was last hidden, where it was, once: the view, then the entry or the row editor. */
  async function restore() {
    const kept = await takeKeptTyping(d.core, d.localState, { now: now(), viewExists: (id) => state.views.some((v) => v.id === id) });
    if (!kept) return;
    await d.openView(kept.view);
    if (kept.kind === 'entry') {
      await d.startEntry(kept.parent ? 'subtask' : 'task', kept.parent ? [kept.parent] : [], kept.text);
    } else if (d.shown(kept.task)) { // in its view's list: a task the view no longer shows has no row to edit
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
      d.post(() => keepTyping(d.localState, typed), 'Keep what is typed');
    },
    /** The page shown again: it still holds what is typed, so nothing kept is left to bring back later. */
    pageShown: () => d.post(() => keepTyping(d.localState, null), 'Forget what was kept'),
    restore: () => d.post(restore, 'Bring back what was typed'),
  };
}
