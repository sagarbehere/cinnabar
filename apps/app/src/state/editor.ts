// The view editor's screen (ADR 112): opening it on a session (ADR 099), the preview and the rule
// check that follow its draft ([UI-21], [DROP-08]), saving, and leaving it ([UI-67]).
import {
  blankTaskRow, chipChoices, displayOutline, dropRuleProblems, dropRuleSamples, groupingOf, newTaskRules, queryTasks, viewChips, viewNeedsRepair,
  type CoreContext, type Schema, type View, type ViewInput,
} from '@cinnabar/core';
import { isIsoDate, type TaskRow } from '@cinnabar/filter';
import { changeRow, createViewEditor, formatPaneDate, PREVIEW_DEBOUNCE_MS, previewItems, rowChips, type EditorTab, type RuleCheck, type RuleRow, type ViewDraft } from '@cinnabar/ui/logic';
import { computed, markRaw, watch, type ShallowRef } from 'vue';
import type { CommandJob, Runner } from '../runner';
import { listFirst, type LeaveTo } from '../screen-keys';
import type { AppState } from './app-state';

export interface EditorDeps {
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  enqueue: Runner['enqueue'];
  /** A command and what follows it in one job; a form shows its error under the field (ADR 053). */
  runThen: (id: string, args: unknown, o: Omit<CommandJob, 'run' | 'problem'>) => Promise<void>;
  /** [UI-58] Closes the screen in the list's place (back to Settings → Views when opened from there). */
  closeScreen: () => void;
  selectView: (id: string) => Promise<void>;
  /** [UI-73] Reports a problem as a toast, for a job's name. */
  showProblem: (error: unknown, job: string) => void;
}

type OpenEditor = NonNullable<AppState['editor']>;

/** The editor's draft for a view, or a new view's. */
export function draftOf(v: View | undefined): ViewDraft {
  return v
    ? {
        name: v.name, filter: v.filter, sort: v.sort, group_by: groupingOf(v), hierarchy_mode: v.hierarchy_mode, chips: v.chips, chip_props: [...v.chip_props],
        drop_rules: v.drop_rules as ViewDraft['drop_rules'], pinned: v.pinned,
      }
    : {
        name: '', filter: { all: [] }, sort: { kind: 'manual' }, group_by: null, hierarchy_mode: 'context', drop_rules: [], pinned: true, chips: 'default', chip_props: [],
      };
}

const asView = (draft: ViewDraft, base: View | undefined): View => ({
  id: base?.id ?? '(draft)', name: draft.name || 'this view', icon: base?.icon ?? null, color: null, filter: draft.filter, layout: 'list',
  layout_opts: base?.layout_opts ?? {}, sort: draft.sort, group_by: draft.group_by,
  hierarchy_mode: draft.hierarchy_mode, chips: draft.chips, chip_props: draft.chip_props, drop_rules: draft.drop_rules, pinned: draft.pinned,
  sidebar_group_id: base?.sidebar_group_id ?? null, order_key: base?.order_key ?? '', is_builtin: base?.is_builtin ?? false,
});

/** [DROP-08] [UI-21] The preview and the rule check for the draft as Save would store it. */
function editorPreview(d: EditorDeps) {
  const { state, core } = d;
  let samples: TaskRow[] = [];

  /** Inferred rules read as the list does: dates as Today or Sun 27 Sep, a parent by its title ([DROP-08]). */
  const friendly = (r: RuleRow): RuleRow => {
    if (r.field === 'parent_id' && r.value) return { ...r, value: d.schema.value?.filter.tasks?.titleOf(r.value) ?? r.value };
    return isIsoDate(r.value) ? { ...r, value: formatPaneDate(r.value, state.today) } : r;
  };

  /** [DROP-08] What a new task gets when added here, and whether the rules work for the sample tasks. */
  function ruleCheck(s: Schema, view: View): RuleCheck {
    const { inferred, alreadyMatches } = newTaskRules(s, view, blankTaskRow(core));
    return {
      inferred: inferred?.map((c) => friendly(changeRow(s.filter, c))) ?? null, alreadyMatches,
      problems: alreadyMatches && !view.drop_rules.length ? [] : dropRuleProblems(core, s, view, samples),
    };
  }

  /** [UI-21] The preview's rows: the first matches, each with its chips as one line. */
  async function showPreview(ed: OpenEditor, s: Schema, draft: ViewDraft, run: number) {
    const outline = await displayOutline(core, s, draft.filter, draft.hierarchy_mode, { sort: draft.sort });
    const shown = previewItems(outline.items);
    const rows = new Map((await queryTasks(core, s, { ids: shown.map((i) => i.id) })).map((r) => [r.id, r]));
    const chipProps = viewChips(draft, s.properties);
    if (run !== previewRun || state.editor !== ed) return;
    ed.preview = {
      count: outline.count,
      rows: shown.map((i) => {
        const r = rows.get(i.id);
        const meta = r ? rowChips(r, { today: state.today, chipProps }).filter((c) => c.kind === 'prop' || c.kind === 'due').map((c) => c.text).join(' · ') : '';
        return { id: i.id, title: String(r?.title ?? '…'), depth: i.depth, context: i.dimmed, meta: i.dimmed ? '' : meta };
      }),
    };
  }

  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewRun = 0;
  /** The preview and the rule check for the draft as Save would store it (none while it doesn't read). */
  function editorChange(draft: ViewDraft | null | undefined) {
    const ed = state.editor;
    const s = d.schema.value;
    if (!ed || !s || !draft) return;
    const base = state.views.find((v) => v.id === ed.viewId);
    ed.check = ruleCheck(s, asView(draft, base));
    clearTimeout(previewTimer);
    const run = ++previewRun;
    previewTimer = setTimeout(() => {
      showPreview(ed, s, draft, run).catch((e: unknown) => {
        if (state.editor === ed) ed.preview = null;
        d.showProblem(e, 'Show the preview'); // [UI-73] R-24: a refused fragment never gets here (ADR 094)
      });
    }, PREVIEW_DEBOUNCE_MS);
  }

  /** [DROP-08] The sample tasks the rule check runs on, read when the editor opens. */
  async function loadSamples(s: Schema) {
    samples = await dropRuleSamples(core, s);
  }
  return { editorChange, loadSamples };
}

/** [UI-67] Leaving the editor: by Save or Cancel, or any other way, which asks first when there are changes. */
function editorLeaving(d: EditorDeps) {
  const { state } = d;
  /**
   * [UI-67] Leaving the view editor any way but Save or Cancel: with unsaved changes it asks first
   * (`editor.leaving`), and `go` runs after "Discard" (`discarded`, ADR 102); asked at the job's turn (ADR 099).
   */
  function leaveEditor(go: LeaveTo, discarded = false): Promise<void> | void {
    if (state.screen !== 'editor') return go();
    if (!discarded && state.editor?.session.hasChanges.value) return void (state.editor.leaving = go);
    state.editor = null;
    state.screen = 'list';
    return go();
  }

  /** [UI-67] A view clicked in the sidebar: its list, in place of any open screen. */
  const openFromSidebar = (id: string) => d.enqueue(() => leaveEditor(async () => { // ADR 053: a key pressed after it acts on the new view
    if (listFirst(state.screen, undefined, 'sidebar')) d.closeScreen(); // [CMD-51] Settings, Help or the Trash (the editor has gone)
    await d.selectView(id);
  }), 'Open the view');

  /** [UI-67] The editor's answer to "Discard your changes?". */
  const editorLeave = {
    stay: () => {
      if (state.editor) state.editor.leaving = null;
    },
    discard: () => d.enqueue(async () => {
      const go = state.editor?.leaving;
      if (go) await leaveEditor(go, true);
    }, 'Leave the editor'),
  };
  return { leaveEditor, openFromSidebar, editorLeave };
}

export function createEditor(d: EditorDeps) {
  const { state } = d;
  const preview = editorPreview(d);
  let editorKey = 0;

  /**
   * ADR 099: one session per opening, on `draft` (else the view's). `returnTo`: the editor was opened from
   * Settings → Views, so Save and Cancel go back there ([UI-58]).
   */
  async function openViewEditor(viewId: string | null, o: { tab?: EditorTab; draft?: ViewDraft; returnTo?: 'settings' } = {}) {
    const s = d.schema.value;
    if (!s) return;
    const v = viewId ? state.views.find((x) => x.id === viewId) : undefined;
    await preview.loadSamples(s);
    state.picker = null;
    state.detailOpen = false;
    const session = markRaw(createViewEditor(o.draft ?? draftOf(v), () => d.schema.value?.filter ?? s.filter, v && viewNeedsRepair(s, v) ? 'text' : o.tab)); // a view that needs repair opens on its text (ADR 098)
    state.editor = { viewId: v?.id ?? null, session, preview: null, check: null, error: null, key: ++editorKey, ...(o.returnTo ? { returnTo: o.returnTo } : {}) };
    state.screen = 'editor';
  }
  // [DROP-08] [UI-21] The preview and the rule check follow the draft as Save would store it. Watched by its
  // content (and each new session): a refreshed schema recomputes `validDraft` without changing it, and the
  // refresh reruns them itself.
  watch([() => state.editor?.session, () => JSON.stringify(state.editor?.session.validDraft.value ?? null)], () => preview.editorChange(state.editor?.session.validDraft.value));

  async function saveView() {
    const ed = state.editor;
    const draft = ed?.session.validDraft.value;
    if (!ed || !draft) return;
    const base = state.views.find((v) => v.id === ed.viewId);
    const view: ViewInput = {
      name: draft.name, filter: draft.filter, sort: draft.sort, group_by: draft.group_by, hierarchy_mode: draft.hierarchy_mode, chips: draft.chips, chip_props: draft.chip_props,
      drop_rules: draft.drop_rules, layout: 'list', layout_opts: base?.layout_opts ?? {}, pinned: draft.pinned,
    };
    await d.runThen('view.save', ed.viewId ? { id: ed.viewId, view } : { view }, {
      field: (problem) => (ed.error = problem),
      after: async () => {
        if (ed.returnTo === 'settings') state.settings.selectedViewId = ed.viewId ?? state.viewId; // a new view is the open one now
        d.closeScreen();
      },
    });
  }

  /** [UI-21] The properties the view editor offers as chips, the default ones marked (ADR 100). */
  const chipOptions = computed(() => chipChoices(d.schema.value?.properties ?? []));

  return {
    ...editorLeaving(d), openViewEditor, saveView, editorChange: preview.editorChange, chipOptions,
    editorSession: computed(() => state.editor?.session),
  };
}
