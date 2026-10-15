// The quick filter (ADR 112; [UI-59], ADR 030): opening it with `F`, narrowing the list while typing,
// closing it, "Save as view", and a tag's tasks ([UI-66]).
import { builtinViewId, quickFilterNote, readQuickFilter, type CoreContext, type Schema, type View } from '@cinnabar/core';
import { formatFilter, type Filter } from '@cinnabar/filter';
import type { EditorTab, ViewDraft } from '@cinnabar/ui/logic';
import type { ComputedRef, ShallowRef } from 'vue';
import type { Runner } from '../runner';
import type { AppState } from './app-state';
import { draftOf } from './editor';

export interface QuickFilterDeps {
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  enqueue: Runner['enqueue'];
  loadOutline: () => Promise<void>;
  /** What belongs to the list goes when a screen takes its place. */
  leaveList: () => void;
  selectView: (id: string) => Promise<void>;
  openViewEditor: (viewId: string | null, o?: { tab?: EditorTab; draft?: ViewDraft }) => Promise<void>;
}

export function createQuickFilter(d: QuickFilterDeps) {
  const { state } = d;
  let focusRequests = 0; // [CMD-28] how many times `F` opened or refocused the quick filter: never reset, so each is its own

  /** `F`: opens the bar with the cursor in its field, or puts the cursor back in it. */
  function open() {
    focusRequests++; // [CMD-28] never restarts, so a close and a reopen count too
    state.quick = state.quick ? { ...state.quick, focus: state.quick.focus + 1 } : { text: '', applied: null, note: null, why: null, focus: 1 };
  }

  const quick = {
    /** Reads the typed text; a half-typed filter keeps the last one that parsed. */
    async type(text: string) {
      const q = state.quick;
      const s = d.schema.value;
      if (!q || !s) return;
      const r = readQuickFilter(text, s.filter);
      const applied = r.kind === 'empty' ? null : r.kind === 'incomplete' ? q.applied : r.filter;
      const note = quickFilterNote(r);
      const changed = JSON.stringify(applied) !== JSON.stringify(q.applied);
      const why = r.kind === 'incomplete' ? r.error : null;
      state.quick = { ...q, text, applied, note, why };
      // Queued, so a fast ↓ after typing acts on the narrowed list, not the one before it.
      if (changed) {
        await d.enqueue(() => d.loadOutline(), 'Show the list');
      }
    },
    close: () => d.enqueue(async () => { // ADR 053: after the keys before it, before the keys after it
      if (!state.quick) return;
      const had = state.quick.applied !== null;
      state.quick = null;
      if (had) await d.loadOutline();
    }, 'Show the list'),
    /** A new view: this view's filter and the typed one, with this view's display settings. */
    async save() {
      const v = d.view.value;
      const q = state.quick;
      if (!v || !q?.applied) return;
      await d.openViewEditor(null, { draft: { ...draftOf(v), name: `${v.name} · ${q.text.trim()}`, filter: { all: [v.filter, q.applied] }, drop_rules: [], pinned: true } });
    },
  };

  /** [UI-66] A tag's tasks: All tasks quick-filtered to the tag, or the open view when All tasks is gone. */
  async function showTag(tag: string) {
    const s = d.schema.value;
    if (!s) return;
    d.leaveList();
    state.screen = 'list'; // Settings → Tags' Show runs in place ([CMD-51])
    state.trash.selected = null; // a Trash row clicked while an Esc was queued is selected after the Trash closed
    const all = builtinViewId(d.core, 'all');
    if (state.views.some((v) => v.id === all) && state.viewId !== all) await d.selectView(all);
    // Set directly, not through quick.type: this runs inside a command's job, and code inside a job never enqueues (ADR 053).
    const applied: Filter = { field: 'tags', op: 'contains', value: tag };
    // The keys stay with the list: the field doesn't take the focus (0).
    state.quick = { text: formatFilter(applied, s.filter), applied, note: null, why: null, focus: state.quick?.focus ?? 0 }; // `#work`
    await d.loadOutline();
  }

  return { quick, open, focusRequests: () => focusRequests, showTag };
}
