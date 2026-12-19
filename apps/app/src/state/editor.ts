// The view editor's screen (ADR 112): opening it on a session (ADR 099), the preview and the rule
// check that follow its draft ([UI-21], [DROP-08]), saving, and leaving it ([UI-67]).
import type { ShowProblem } from '../errors';
import {
  canonicalJson,
  chipChoices,
  countByDefault,
  filterCount,
  displayOutline,
  dropRuleSamples,
  listGroupingOf,
  queryTasks,
  viewChips,
  viewNeedsRepair,
  viewRuleCheck,
  type CoreContext,
  type Schema,
  type UiActions,
  type View,
  type DecodedTask,
} from '@cinnabar/core';
import { isIsoDate } from '@cinnabar/filter';
import {
  canSave,
  changedFields,
  changeRow,
  createViewEditor,
  draftAsView,
  draftOf,
  toViewInput,
  formatPaneDate,
  PREVIEW_DEBOUNCE_MS,
  previewChipLine,
  previewRows,
  buildRows,
  groupRowsOf,
  isHeading,
  rowChips,
  type EditorTab,
  type PreviewRow,
  type RuleCheck,
  type RuleRow,
  type ViewDraft,
} from '@cinnabar/ui/logic';
import { computed, markRaw, watch, type ShallowRef } from 'vue';
import { type JobRunThen, type Runner, type OnRefresh } from '../runner';
import { listFirst, type LeaveTo, type RunBy } from '../screen-keys';
import type { AppState } from './app-state';
import { closeAboveScreen, typingOverlayOpen } from './overlays';

export interface EditorDeps {
  /** ADR 159: adds this module's step to the one refresh. */
  onRefresh: OnRefresh;
  state: AppState;
  core: CoreContext;
  schema: ShallowRef<Schema | null>;
  enqueue: Runner['enqueue'];
  /** Inside a job: a command and what follows it; a form shows its error under the field (ADR 053, `runThenNow`). */
  runThenNow: JobRunThen;
  /** [UI-58] Closes the screen in the list's place (back to Settings → Views when opened from there). */
  closeScreen: () => void;
  /** [CMD-51] A screen in the list's place, and back to the list (`screens.ts`, ADR 127). */
  showScreen: (screen: 'editor') => void;
  toList: () => void;
  openView: (id: string) => Promise<void>;
  /** [UI-73] Reports a problem as a toast, for a job's name. */
  showProblem: ShowProblem;
  /** [UI-97] The existing tags, which the value boxes offer. */
  loadTags: () => Promise<void>;
}

type OpenEditor = NonNullable<AppState['editor']>;

/** [UI-21] The preview's rows: the first matches, each with its chips as one line, under the list's group headings (ADR 212's amendment, point 8). */
async function previewOf(d: EditorDeps, s: Schema, draft: ViewDraft): Promise<NonNullable<OpenEditor['preview']>> {
  const { state, core } = d;
  const grouped = { group_by: draft.group_by }; // ADR 212's amendment, point 8: grouped as the list will be
  const grouping = listGroupingOf(grouped, s.filter);
  const outline = await displayOutline(core, s, draft.filter, draft.hierarchy_mode, {
    sort: draft.sort,
    ...(grouping ? { grouping } : {}),
  });
  const shown = previewRows(
    buildRows(outline.items, {
      ...groupRowsOf(grouped, s.filter),
      groupCounts: outline.groupCounts ?? {},
      collapsed: new Set(),
      titleOf: () => '',
      today: state.today,
    }),
  );
  const rows = new Map(
    (await queryTasks(core, s, { ids: shown.flatMap((r) => (r.kind === 'task' ? [r.id] : [])) })).map((r) => [r.id, r]),
  );
  const chipProps = viewChips(draft, s.properties, s.builtinChips);
  return {
    count: await filterCount(core, s, draft.filter), // [UI-21] ADR 248: counted as the header counts, split by Someday
    rows: shown.map((line): PreviewRow => {
      if (isHeading(line)) return { kind: 'heading', key: line.key, title: line.title };
      const { item } = line;
      const r = rows.get(item.id);
      const meta = r
        ? previewChipLine(
            rowChips(r, {
              today: state.today,
              timeZone: core.clock.timeZone,
              timeFormat: s.timeFormat,
              workdays: s.workdays,
              chipProps,
              below: 'open', // the preview's line shows neither kind of a parent's count ([UI-21])
            }),
          )
        : '';
      return {
        kind: 'task',
        key: line.key,
        id: item.id,
        title: r?.title ?? '…',
        depth: line.depth,
        context: item.dimmed,
        meta: item.dimmed ? '' : meta,
      };
    }),
  };
}

/** [DROP-08] [UI-21] The preview and the rule check for the draft as Save would store it. */
function editorPreview(d: EditorDeps) {
  const { state, core } = d;
  let samples: DecodedTask[] = [];

  /** Inferred rules read as the list does: dates as Today or Sun 27 Sep, a parent by its title ([DROP-08]). */
  const friendly = (r: RuleRow): RuleRow => {
    if (r.field === 'parent_id' && r.value)
      return { ...r, value: d.schema.value?.filter.tasks?.titleOf(r.value) ?? r.value };
    return isIsoDate(r.value) ? { ...r, value: formatPaneDate(r.value, state.today) } : r;
  };

  /** [DROP-08] What a new task gets when added here, and whether the rules work for the sample tasks (core's check). */
  function ruleCheck(s: Schema, view: View): RuleCheck {
    const check = viewRuleCheck(core, s, view, samples);
    return { ...check, inferred: check.inferred?.map((c) => friendly(changeRow(s.filter, c))) ?? null };
  }

  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewRun = 0;
  async function showPreview(ed: OpenEditor, s: Schema, draft: ViewDraft, run: number) {
    const shown = await previewOf(d, s, draft);
    if (run !== previewRun || state.editor !== ed) return;
    ed.preview = shown;
  }

  /** The preview and the rule check for the draft as Save would store it (none while it doesn't read). */
  function editorChange(draft: ViewDraft | null | undefined) {
    const ed = state.editor;
    const s = d.schema.value;
    if (!ed || !s || !draft) return;
    const base = state.views.find((v) => v.id === ed.viewId);
    ed.check = ruleCheck(s, draftAsView(draft, base));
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
    d.toList();
    return go();
  }

  /**
   * [CMD-51] [UI-110] Inside a job: a view or a task opened from outside the list (a sidebar view, the palette's pick, a
   * reminder's click; R-441): the view editor left first, asking about unsaved changes ([UI-67]), then the questions,
   * dialogs and pickers over it closed (`closeAboveScreen`), then a screen in the list's place, then `open`.
   */
  const openFromOutside = (open: () => Promise<void>, by: RunBy): Promise<void> | void =>
    leaveEditor(async () => {
      closeAboveScreen(state, d.closeScreen); // a question, dialog or picker a click from the OS came over (review F2 of c18cad5)
      if (listFirst(state.screen, undefined, by)) d.closeScreen(); // the editor has gone
      await open();
    });

  /** [UI-67] A view clicked in the sidebar: its list, in place of any open screen. */
  const openFromSidebar = (id: string) =>
    d.enqueue(() => openFromOutside(() => d.openView(id), 'sidebar'), 'Open the view'); // ADR 053: a key pressed after it acts on the new view

  /** [UI-67] The editor's answer to "Discard your changes?". */
  const editorLeave = {
    stay: () => {
      if (state.editor) state.editor.leaving = null;
    },
    discard: () =>
      d.enqueue(async () => {
        const go = state.editor?.leaving;
        if (go) await leaveEditor(go, true);
      }, 'Leave the editor'),
  };
  /**
   * [UI-57] A right-click on a sidebar view opens it as a click does ([UI-67] included), and the menu then acts on it (Q50,
   * ADR 127). [UI-83] D77: on the phone's views screen a long-press opens the menu for the view pressed, without opening it.
   */
  function onViewContext(id: string) {
    state.menuGroup = null; // [UI-114] the menu is this view's
    if (state.phone) return void (state.menuView = id);
    return id !== state.viewId || state.screen !== 'list' ? openFromSidebar(id) : undefined;
  }
  return { leaveEditor, openFromOutside, openFromSidebar, onViewContext, editorLeave };
}

/** Opening the editor: a session on a view's draft, or on a new one's. */
function editorOpening(d: EditorDeps, preview: ReturnType<typeof editorPreview>) {
  const { state } = d;
  let editorKey = 0;

  /**
   * ADR 099: one session per opening, on `draft` (else the view's). `returnTo`: the editor was opened from
   * Settings → Views, so Save and Cancel go back there ([UI-58]).
   */
  async function openViewEditor(
    viewId: string | null,
    o: { tab?: EditorTab; draft?: ViewDraft; returnTo?: 'settings' } = {},
  ) {
    const s = d.schema.value;
    if (!s) return;
    const v = viewId ? state.views.find((x) => x.id === viewId) : undefined;
    await Promise.all([preview.loadSamples(s), d.loadTags()]); // [UI-97] the existing tags, for the value boxes
    d.showScreen('editor'); // [CMD-51] what belongs to the list goes, as for every screen (Q49)
    const session = markRaw(
      createViewEditor(
        o.draft ?? draftOf(v, s.filter),
        () => d.schema.value?.filter ?? s.filter,
        v && viewNeedsRepair(s, v) ? 'text' : o.tab,
        { stored: draftOf(v, s.filter), countByDefault: countByDefault(d.core, v) },
      ),
    ); // a view that needs repair opens on its text (ADR 098); [VIEW-21] its count's default
    state.editor = {
      viewId: v?.id ?? null,
      session,
      preview: null,
      check: null,
      error: null,
      key: ++editorKey,
      ...(o.returnTo ? { returnTo: o.returnTo } : {}),
    };
  }
  return openViewEditor;
}

/**
 * The commands' ways into the editor (`UiActions`): a view, or a new one; [UI-59] a new one from core's `savedQuickView`, with
 * the view's settings. ADR 164: run from Settings → Views, Save and Cancel go back there ([UI-58]), and a view that isn't open
 * opens first, as the sidebar's menu opens it ([UI-57]).
 */
function editorWaysIn(d: EditorDeps, openViewEditor: ReturnType<typeof editorOpening>) {
  const { state } = d;
  const fromHere = (): { returnTo?: 'settings' } => (state.screen === 'settings' ? { returnTo: 'settings' } : {});
  const ui: Pick<UiActions, 'openViewEditor' | 'openNewView'> = {
    openViewEditor: async (viewId, tab) => {
      const back = fromHere();
      if (viewId && viewId !== state.viewId) await d.openView(viewId);
      await openViewEditor(viewId, { ...(tab ? { tab } : {}), ...back });
    },
    openNewView: async ({ from, ...start }) => {
      const s = d.schema.value;
      if (s) await openViewEditor(null, { draft: { ...draftOf(from, s.filter), ...start }, ...fromHere() });
    },
  };
  return ui;
}

export function createEditor(d: EditorDeps) {
  const { state } = d;
  const preview = editorPreview(d);
  const openViewEditor = editorOpening(d, preview);
  // [DROP-08] [UI-21] The preview and the rule check follow the draft as Save would store it. Watched by its
  // content (and each new session): a refreshed schema recomputes `validDraft` without changing it, and the
  // refresh reruns them itself.
  watch([() => state.editor?.session, () => canonicalJson(state.editor?.session.validDraft.value ?? null)], () =>
    preview.editorChange(state.editor?.session.validDraft.value),
  );

  /**
   * Save, as a job (R-147, ADR 126): what it sends is decided at its turn. A question or picker that opened over the
   * editor since the press ("Discard your changes…?" after a ⌘1) was what it was typed for: nothing is saved ([CMD-28]).
   */
  const saveView = () =>
    d.enqueue(async () => {
      if (typingOverlayOpen(state)) return;
      const ed = state.editor;
      const draft = ed?.session.validDraft.value;
      if (!ed || !draft || !canSave(ed.session, ed.check)) return; // [DROP-08] the button's rule, for every way to save
      // ADR 126: an existing view gets what this editor changed; `updateView` adds what saving repairs, from the view as stored.
      const args = ed.viewId
        ? { id: ed.viewId, view: changedFields(ed.session.opened, draft) }
        : { view: toViewInput(draft) };
      await d.runThenNow('view.save', args, {
        field: (problem) => (ed.error = problem),
        after: async () => {
          if (ed.returnTo === 'settings') state.settings.selectedViewsItem = ed.viewId ?? state.viewId; // a new view is the open one now
          d.closeScreen();
        },
      });
    }, 'view.save');

  // ADR 099: a change from elsewhere reaches the preview and the rule check.
  d.onRefresh('the view editor', () => {
    if (state.screen === 'editor') preview.editorChange(state.editor?.session.validDraft.value);
  });

  /** [UI-21] The properties the view editor offers as chips, the default ones marked (ADR 100). */
  const chipOptions = computed(() => chipChoices(d.schema.value?.properties ?? [], d.schema.value?.builtinChips ?? []));

  const ui = editorWaysIn(d, openViewEditor);

  return {
    ...editorLeaving(d),
    openViewEditor,
    saveView,
    chipOptions,
    ui,
    editorSession: computed(() => state.editor?.session),
  };
}
