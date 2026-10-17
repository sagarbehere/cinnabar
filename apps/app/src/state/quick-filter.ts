// The quick filter (ADR 112; [UI-59], ADR 030): opening it with `F`, narrowing the list while typing,
// closing it, "Save as view", and a tag's tasks ([UI-66]).
import { builtinViewId, quickFilterNote, readQuickFilter, type CoreContext, type Schema, type View } from '@cinnabar/core';
import { formatFilter, type Filter } from '@cinnabar/filter';
import { draftOf, type EditorTab, type ViewDraft } from '@cinnabar/ui/logic';
import type { ComputedRef, ShallowRef } from 'vue';
import type { Runner } from '../runner';
import type { AppState } from './app-state';

export interface QuickFilterDeps {
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  view: ComputedRef<View | undefined>;
  enqueue: Runner['enqueue'];
  loadOutline: () => Promise<void>;
  /** Back to the list, what belonged to it gone (`screens.ts`, ADR 127). */
  toList: () => void;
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
    /**
     * The typed text, at once: it is the field's own (an input bound to text set later would be put back on a
     * re-render). Reading it as a filter and the reload are one job (ADR 127): a job queued before the key sees
     * the filter its list was loaded with, and a fast ↓ after it the narrowed list. A half-typed filter keeps the last one that parsed.
     */
    type: (text: string) => {
      if (!state.quick) return Promise.resolve();
      state.quick = { ...state.quick, text };
      return d.enqueue(async () => {
        const q = state.quick;
        const s = d.schema.value;
        if (!q || !s) return;
        const r = readQuickFilter(text, s.filter);
        const applied = r.kind === 'empty' ? null : r.kind === 'incomplete' ? q.applied : r.filter;
        const changed = JSON.stringify(applied) !== JSON.stringify(q.applied);
        state.quick = { ...q, applied, note: quickFilterNote(r), why: r.kind === 'incomplete' ? r.error : null };
        if (changed) await d.loadOutline();
      }, 'Show the list');
    },
    close: () => d.enqueue(async () => { // ADR 053: after the keys before it, before the keys after it
      if (!state.quick) return;
      const had = state.quick.applied !== null;
      state.quick = null;
      if (had) await d.loadOutline();
    }, 'Show the list'),
    /** A new view: this view's filter and the typed one, with this view's display settings. */
    save: () => d.enqueue(async () => { // ADR 127: the editor opens at its turn, on the view and text as they are then
      const v = d.view.value;
      const q = state.quick;
      if (!v || !q?.applied) return;
      await d.openViewEditor(null, { draft: { ...draftOf(v), name: `${v.name} · ${q.text.trim()}`, filter: { all: [v.filter, q.applied] }, drop_rules: [], pinned: true } });
    }, 'Save as view'),
  };

  /** [UI-66] A tag's tasks: All tasks quick-filtered to the tag, or the open view when All tasks is gone. */
  async function showTag(tag: string) {
    const s = d.schema.value;
    if (!s) return;
    d.toList(); // Settings → Tags' Show runs in place ([CMD-51]); what belonged to the list goes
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
