// App state: wires core, storage and the UI. Components render it; every change goes through
// a command ([CMD-02]).
import {
  APP_DISPLAY_NAME,
  blankTaskRow, builtinViewId, listTrash, type TrashItem, CoreError, createContext, createDefaultRegistry, displayOutline, dropRuleProblems, ensureBuiltinViews,
  formatKeys, importToastText, isDropTarget, loadSchema, loadSidebarGroups, loadViews, moveToTargets, retireOldBuiltinViews, planViewRules, previewTypeChange, propertyUsage, queryTasks, readQuickFilter, shortcutSheet,
  normalizeTag, repairCycles, tagUsage, UndoStack, viewBranch, viewNeedsRepair, viewsMentioningTag, weekStart, withTasksView,
  type TagUsage, type QuickValues, type RowEdit, parseDateInput, parseDuration,
  type Clock, type CommandContext, type CommandEvent, type LocalState, type Outline, type OutlineItem, type PropertyDef, type Schema, type UiActions,
  type View, type ViewInput,
} from '@cinnabar/core';
import { compileFilter, evaluateFilter, formatFilter, type Filter, type TaskRow } from '@cinnabar/filter';
import type { StorageAdapter } from '@cinnabar/storage';
import type { StorageFault } from '@cinnabar/storage/adapter';
import {
  buildRows, changeRow, CLICK_GUARD_MS, formatDuration, ownTints, type OwnTint, tagPickerItems, draggedSubtree, LINGER_MS, dropToastText, formatDeletedAt, listDropAt, type ListDrop, filterSummary, formatDayDate, propertyText, rowChips, taskOfKey, timerNow, QUEUE_WATCHDOG_MS,
  type EditableProperty, type IconName, type ListRow, type PickerItem, type PreviewRow, type PropertyUsageInfo, type RowData,
  type RuleCheck, type RuleRow, type HelpPageKey, type SettingsSection, type SettingsView, type SettingsViewGroup, type ThemePreference, type TypePreview, type ViewDraft,
} from '@cinnabar/ui';
import { computed, reactive, shallowRef, watch } from 'vue';
import { problemReporter } from './errors';
import { lingerTimers, statusChanged, type Linger } from './linger';
import { createRunner, StuckJobError } from './runner';

export type PickerKind =
  | 'palette' | 'do_date' | 'due_date' | 'deadline' | 'tags' | 'move' | 'property' | 'property-value'
  | 'pin-group' | 'show-tag';

export type Screen = 'list' | 'settings' | 'editor' | 'help' | 'trash';
export type EditorTab = 'builder' | 'text';

export interface AppOptions {
  storage: StorageAdapter;
  localState: LocalState;
  clock: Clock;
  device: string;
  platform: 'mac' | 'other';
  /** The device's theme preference ([UI-02], [UI-22]). */
  theme?: { readonly preference: ThemePreference; set(next: ThemePreference): Promise<void> };
  /** Saves a file for the user (the JSON export). */
  download?: (name: string, text: string) => void;
  /** [UI-73] A storage fault the store found itself: a queued job that never settled (ADR 053). Required, so none is dropped. */
  onFault: (fault: StorageFault) => void;
  /** How long a task that stops matching stays in place ([UI-17]); LINGER_MS unless a test shortens it. */
  lingerMs?: number;
}

const BUILTIN_STYLE: Record<string, { icon: IconName; tone: string; filled?: boolean; counted: boolean }> = {
  inbox: { icon: 'inbox', tone: 'acc', counted: true },
  today: { icon: 'star', tone: 'star', filled: true, counted: true },
  upcoming: { icon: 'calendar', tone: 'red', counted: false },
  anytime: { icon: 'layers', tone: 'anytime', counted: false },
  someday: { icon: 'archive', tone: 'someday', counted: false },
  logbook: { icon: 'check', tone: 'logbook', counted: false },
  all: { icon: 'list', tone: 'mute', counted: false }, // [VIEW-15]
};

/** Commands that act on the screen they're run from (the Trash, Help) instead of the list behind it. */
const STAYS_ON_SCREEN = new Set(['palette.open', 'edit.undo', 'edit.redo', 'selection.up', 'selection.down', 'detail.close']);
const staysOnScreen = (id: string) => STAYS_ON_SCREEN.has(id) || id.startsWith('trash.') || id.startsWith('help.');
/** [CMD-32] The keys that work in the Trash: its own, moving, Esc, and the ones that go elsewhere. */
const TRASH_KEYS = (id: string) => staysOnScreen(id) || id.startsWith('view.jump.') || id === 'settings.open';

export async function createAppStore(o: AppOptions) {
  const core = createContext({ storage: o.storage, device: o.device, clock: o.clock });
  const registry = createDefaultRegistry();
  const undo = new UndoStack();
  await ensureBuiltinViews(core);
  await retireOldBuiltinViews(core); // [VIEW-02]
  await repairCycles(core);
  const builtinKeyOf = new Map(Object.keys(BUILTIN_STYLE).map((k) => [builtinViewId(core, k), k]));

  const schema = shallowRef<Schema | null>(null);
  const state = reactive({
    views: [] as View[],
    groups: [] as { id: string; name: string }[],
    counts: {} as Record<string, number>,
    viewId: '',
    outline: [] as OutlineItem[],
    /** [UI-10] For each task, the open tasks below it that the view matches. */
    shownBelow: {} as Record<string, number>,
    count: 0,
    /** [UI-60] A help page in the right-hand pane (the detail pane's place), or null. */
    helpPane: null as null | 'syntax',
    /**
     * [UI-59] The quick filter while it's open: the typed text, the filter it applies (the last one
     * that parsed), and a note on how the text was read. Never stored or synced.
     */
    quick: null as null | { text: string; applied: Filter | null; note: string | null; why: string | null; focus: number },
    rows: new Map<string, TaskRow>(),
    selection: [] as string[],
    anchor: null as string | null,
    activeId: null as string | null,
    editingId: null as string | null,
    /** [UI-70] The edited task's own fields, read when the row editor opens (a refresh doesn't change them). */
    editOwn: [] as OwnTint[],
    /** [UI-31] Outline the keyboard cursor's row: after a key, not after a mouse click in the list. */
    showCursor: true,
    detailOpen: false,
    picker: null as { kind: PickerKind; key?: string } | null,
    pickerTasks: [] as { id: string; title: string }[],
    pickerViews: [] as View[],
    tags: [] as string[],
    toast: null as { message: string; action?: string } | null,
    collapsed: new Set<string>((await o.localState.get<string[]>('collapsed')) ?? []),
    lingering: new Map<string, Linger>(),
    /**
     * [CMD-27] [CMD-29] The entry row while creating tasks: the parent the new task goes under
     * (null: top level) and where among its siblings (first, last, or right after one).
     * `fallback` keeps it where it was drawn until the task it follows is in the list (or if it leaves).
     */
    entry: null as null | {
      parent: string | null; place: 'first' | 'last' | { after: string }; fallback: { key: string | null; depth: number } | null;
      /** The task entered just before, on this level: what Tab nests under ([CMD-27]). */
      previous?: string;
    },
    /** Whether a text field has focus (pauses the countdown of a selected lingering task, [UI-17]). */
    textFocused: false,
    today: o.clock.today(),
    screen: 'list' as Screen,
    /** [UI-60] The Help screen's page. */
    helpPage: 'creating' as HelpPageKey, // [UI-60] Help opens on the page last shown, Creating tasks at first
    /** [UI-63] What the Trash holds (also the sidebar's badge, [UI-62]) and its selected row. */
    trash: { items: [] as TrashItem[], selected: null as string | null },
    editor: null as null | {
      viewId: string | null; tab: EditorTab; initial: ViewDraft; preview: { count: number; rows: PreviewRow[] } | null;
      check: RuleCheck | null; error: string | null; key: number; returnTo?: 'settings';
      /** [UI-67] Whether it holds changes that weren't saved, and the sidebar view waiting for "Discard". */
      dirty?: boolean; leaving?: string | null;
    },
    settings: {
      section: 'general' as SettingsSection, selectedViewId: null as string | null, selectedKey: null as string | null, usage: null as PropertyUsageInfo | null,
      preview: null as TypePreview | null, keyError: null as string | null, weekStart: 1, theme: (o.theme?.preference ?? 'system') as ThemePreference,
      /** [UI-65] Settings → Tags: every tag, the selected one, the views that mention it, a rename error. */
      tags: [] as TagUsage[], selectedTag: null as string | null, tagViews: [] as string[], tagError: null as string | null,
    },
    /** [TREE-11] The question "Complete … and its N open subtasks?", while it's open. */
    ask: null as null | { title: string | null; tasks: number; subtasks: number },
    drag: null as null | {
      ids: string[]; rows: Set<string>; originDepth: number; startX: number; x: number; y: number;
      over: null | { kind: 'list'; drop: ListDrop } | { kind: 'view'; viewId: string; x: number; y: number };
      targets: Record<string, { ok: boolean; text: string }>;
    },
  });

  const view = computed(() => state.views.find((v) => v.id === state.viewId));
  /** [CMD-33] When a row last left the list: checkbox clicks right after it are ignored. */
  let rowLeftAt = 0;
  /** The view the outline was last loaded for (switching views isn't rows leaving). */
  let outlineOf = '';
  const justShifted = () => timerNow() - rowLeftAt < CLICK_GUARD_MS;
  const builtinKey = (id: string) => builtinKeyOf.get(id);

  // ---------------------------------------------------------------- loading

  async function loadCounts(views: View[], s: Schema) {
    // [PROP-18] A view that needs repair just has no count (checked, not caught: ADR 052).
    const counted = views
      .filter((v) => (!v.is_builtin || BUILTIN_STYLE[builtinKey(v.id) ?? '']?.counted) && !viewNeedsRepair(s, v))
      .map((v) => ({ v, part: compileFilter(v.filter, s.compile) }));
    if (!counted.length) return {};
    const parts = counted.map((c) => c.part);
    const [row] = await o.storage.query({
      sql: `${withTasksView(core, s)} SELECT ${parts.map((p, i) => `coalesce(sum(${p.sql}), 0) AS c${i}`).join(', ')} FROM tasks_v`,
      params: parts.flatMap((p) => p.params),
    });
    return Object.fromEntries(counted.map((c, i) => [c.v.id, Number(row?.[`c${i}`] ?? 0)]));
  }

  /** [UI-59] What the list shows: the view's filter, narrowed by the quick filter while it's on. */
  const shownFilter = (v: View): Filter => (state.quick?.applied ? { all: [v.filter, state.quick.applied] } : v.filter);

  async function loadOutline() {
    const s = schema.value;
    const v = view.value;
    if (!s || !v) return;
    const groupField = v.group_by?.by === 'field' && ['do_date', 'due_date', 'deadline'].includes(v.group_by.field)
      ? (v.group_by.field as 'do_date' | 'due_date' | 'deadline')
      : undefined;
    // [PROP-18] A view that needs repair shows nothing rather than stopping every refresh.
    const outline: Outline = viewNeedsRepair(s, v) ? { items: [], count: 0 } : await displayOutline(core, s, shownFilter(v), v.hierarchy_mode, { // grouping never changes it ([FILT-15])
      lingering: new Set(state.lingering.keys()),
      lingeringGroups: new Map([...state.lingering].flatMap(([id, l]) => (l.group !== undefined ? [[id, l.group] as const] : []))),
      sort: v.sort, // [VIEW-11]
      ...(groupField ? { groupField } : {}),
    });
    const before = navigable.value;
    const was = outlineOf === v.id ? state.outline.map((i) => i.id) : [];
    state.outline = outline.items;
    outlineOf = v.id;
    const now = new Set(state.outline.map((i) => i.id));
    if (was.some((id) => !now.has(id))) rowLeftAt = timerNow(); // [CMD-33] a row left this view's list
    state.count = outline.count;
    state.shownBelow = outline.shownBelow ?? {}; // [UI-10] for the open-subtasks chip's label
    followList(before);
  }

  /**
   * [UI-48] Selected tasks that left the list leave the selection and close the detail pane; the
   * cursor moves to the row that took their place. Tasks that weren't in the list (opened from
   * the palette) are left alone.
   */
  function followList(before: readonly string[]) {
    const keys = navigable.value;
    const now = new Set(keys);
    const tasksNow = new Set(keys.map(taskOfKey));
    const hadRow = (id: string) => before.some((k) => taskOfKey(k) === id);
    const leaving = state.selection.filter((id) => !tasksNow.has(id) && hadRow(id));
    const cursor = state.activeId;
    const cursorGone = cursor !== null && !now.has(cursor) && before.includes(cursor);
    if (!leaving.length && !cursorGone) return;
    state.selection = state.selection.filter((id) => !leaving.includes(id));
    if (leaving.length) state.detailOpen = false;
    // The cursor's task is still in the list, in another row (e.g. it moved to another date group).
    const same = cursorGone ? keys.find((k) => taskOfKey(k) === taskOfKey(cursor)) : undefined;
    if (same) {
      state.activeId = same;
      return;
    }
    if (!cursorGone && state.selection.length) return;
    const from = cursorGone ? before.indexOf(cursor) : before.findIndex((k) => taskOfKey(k) === leaving[0]);
    const next = before.slice(from + 1).find((k) => now.has(k)) ?? before.slice(0, from).reverse().find((k) => now.has(k));
    if (!next) {
      state.activeId = null;
      state.anchor = null;
    } else if (state.selection.length) state.activeId = next;
    else select(next, 'replace');
  }

  const loading = new Set<string>();
  async function loadRows(ids: readonly string[], force = false) {
    const s = schema.value;
    if (!s) return;
    const wanted = ids.filter((id) => force || (!state.rows.has(id) && !loading.has(id)));
    if (!wanted.length) return;
    wanted.forEach((id) => loading.add(id));
    try {
      for (const r of await queryTasks(core, s, { ids: wanted })) state.rows.set(r.id, r);
    } finally {
      wanted.forEach((id) => loading.delete(id));
    }
  }

  /**
   * [UI-63] Reloads the Trash. A selected row that went (restored or deleted forever) hands the
   * selection to the row that took its place, so R and ⌫ can go on down the list.
   */
  async function loadTrash() {
    const before = state.trash.items.map((i) => i.id);
    state.trash.items = await listTrash(core);
    const ids = state.trash.items.map((i) => i.id);
    const selected = state.trash.selected;
    if (selected === null || ids.includes(selected)) return;
    const next = before.slice(before.indexOf(selected) + 1).find((id) => ids.includes(id));
    state.trash.selected = state.screen === 'trash' ? (next ?? ids.at(-1) ?? null) : null;
  }

  let refreshing: Promise<void> | null = null;
  let again = false;
  async function refresh(): Promise<void> {
    if (refreshing) {
      again = true;
      return refreshing;
    }
    refreshing = (async () => {
      do {
        again = false;
        state.today = o.clock.today();
        schema.value = await loadSchema(core);
        state.views = await loadViews(core);
        state.groups = await loadSidebarGroups(core);
        if (!state.views.some((v) => v.id === state.viewId)) {
          const last = await o.localState.get<string>('lastView');
          // [VIEW-02] Today may have been deleted: then the first view left.
          state.viewId = state.views.find((v) => v.id === last)?.id ?? state.views.find((v) => v.id === builtinViewId(core, 'today'))?.id ?? state.views[0]?.id ?? '';
        }
        state.counts = await loadCounts(state.views, schema.value);
        await loadOutline();
        // Reload cached rows (they may have changed) plus top-level context rows and the detail task.
        const inView = new Set(state.outline.map((i) => i.id));
        for (const id of [...state.rows.keys()]) if (!inView.has(id) && !state.selection.includes(id)) state.rows.delete(id);
        const headings = state.outline.filter((i) => i.depth === 0 && i.dimmed).map((i) => i.id);
        await loadRows([...new Set([...state.rows.keys(), ...headings, ...state.selection])], true);
        state.selection = state.selection.filter((id) => state.rows.has(id));
        await pruneLingering();
        await loadTrash();
        if (state.screen === 'settings' && state.settings.section === 'tags') await loadTags(); // [UI-65]
        await retireOldBuiltinViews(core); // [VIEW-02] likewise
        await repairCycles(core);
      } while (again);
    })();
    try {
      await refreshing;
    } finally {
      refreshing = null;
    }
  }

  // Any change to the data, local or synced, refreshes the view ([SYNC-03]).
  // [UI-73] What a failed command or list load says (ADR 052); never silent.
  const { problemOf } = problemReporter({ titleOf: (id) => registry.get(id)?.title ?? id, log: (e) => console.error(e) });
  // ADR 053: everything that reads or changes list state runs in one serial queue, so a fast typist's
  // keys apply in order (e.g. switching view, then moving the selection in the new view). A job that
  // throws is toasted; one that never settles is a storage fault ([UI-73]) and the queue moves on.
  const { enqueue, post } = createRunner({
    timeoutMs: QUEUE_WATCHDOG_MS,
    report: (error, job) => (error instanceof StuckJobError ? o.onFault({ kind: 'runtime', detail: error }) : toast(problemOf(error, job))),
  });

  const changeSignal = {
    sql: `SELECT (SELECT max(updatedAt) FROM task) a, (SELECT count(*) FROM task) b, (SELECT max(updatedAt) FROM task_tag) c,
      (SELECT max(updatedAt) FROM task_prop) d, (SELECT max(updatedAt) FROM view) e, (SELECT max(updatedAt) FROM property_def) f,
      (SELECT max(coalesce(updatedAt, createdAt)) FROM setting) g`,
    params: [],
  };
  let lastSignal = '';
  o.storage.subscribe(changeSignal, (rows) => {
    const sig = JSON.stringify(rows);
    if (sig === lastSignal) return;
    lastSignal = sig;
    post(() => refresh(), 'Show the list'); // ADR 053; R-23 makes this the one refresh path
  });

  // ---------------------------------------------------------------- derived for rendering

  const chipProps = computed(() => {
    const s = schema.value;
    const v = view.value;
    if (!s || !v) return [];
    // Views list their chips; until a view is edited, properties marked show_as_chip are used.
    const keys = v.chip_props.length ? v.chip_props : s.properties.filter((p) => p.show_as_chip).map((p) => p.key);
    return keys.flatMap((k) => s.properties.filter((p) => p.key === k));
  });

  const listRows = computed<ListRow[]>(() =>
    buildRows(state.outline, {
      groupBy: view.value?.group_by ?? null,
      collapsed: state.collapsed,
      titleOf: (id) => String(state.rows.get(id)?.title ?? schema.value?.filter.tasks?.titleOf(id) ?? '…'),
      fieldOf: (id) => state.outline.find((i) => i.id === id)?.groupValue ?? null,
      today: state.today,
    }),
  );

  const rowData = computed(() => {
    const out = new Map<string, RowData>();
    for (const [id, r] of state.rows) {
      out.set(id, { title: String(r.title), status: String(r.status), chips: rowChips(r, { today: state.today, chipProps: chipProps.value, shownBelow: state.shownBelow[id] ?? 0 }) });
    }
    return out;
  });

  const navigable = computed(() =>
    listRows.value.flatMap((r) => (r.kind === 'task' ? [r.key] : [])), // row keys ([FILT-14])
  );

  /** [UI-61] A command's key for tooltips, from the registry. */
  const keyOf = (id: string): string | undefined => {
    const k = registry.get(id)?.keys?.[0];
    return k ? formatKeys(k.keys, o.platform) : undefined;
  };

  /** [UI-61] A pinned view's ⌘1–9 key (the same order jumpToPinnedView uses). */
  const jumpKey = (id: string) => {
    const n = state.views.filter((x) => x.pinned).findIndex((x) => x.id === id) + 1;
    return n >= 1 && n <= 9 ? keyOf(`view.jump.${n}`) : undefined;
  };

  /** [TREE-11] The answer to "Complete … and its open subtasks?": run the command again with it, or not. */
  function answerAsk(subtasks: 'all' | 'only-this' | null): Promise<void> {
    state.ask = null;
    return subtasks ? run('task.toggleComplete', { subtasks }) : Promise.resolve();
  }

  /** [VIEW-17] The notice above the list when the open view's task is done, in the Trash or gone. */
  const viewNotice = computed(() => {
    const s = schema.value;
    const v = view.value;
    const b = s && v && state.screen === 'list' ? viewBranch(s, v) : null;
    if (!b || b.state === 'open') return null;
    const message = b.state === 'done' ? `“${b.title}” is done.` : b.state === 'trash' ? `“${b.title}” is in the Trash.` : 'The task this view showed was deleted forever.';
    const ids = b.state === 'gone' ? ['view.delete'] : [...(b.state === 'trash' ? ['view.restoreTask'] : []), ...(v!.pinned ? ['view.unpin'] : []), 'view.delete'];
    const icon: IconName = b.state === 'done' ? 'check' : b.state === 'trash' ? 'trash' : 'blocked';
    return { message, icon, actions: ids.map((id) => ({ id, label: registry.get(id)?.title ?? id })) };
  });

  const sidebar = computed(() => {
    const builtin = state.views.filter((v) => v.is_builtin && v.pinned).map((v) => { // [VIEW-16] built-ins can be unpinned too
      const style = BUILTIN_STYLE[builtinKey(v.id) ?? ''];
      return { id: v.id, name: v.name, icon: style?.icon ?? 'filter', tone: style?.tone, filled: style?.filled, count: style?.counted ? state.counts[v.id] : undefined, keys: jumpKey(v.id) };
    });
    const s = schema.value;
    const entry = (v: View) => {
      const b = s ? viewBranch(s, v) : null; // [VIEW-17]
      return {
        id: v.id, name: v.name, icon: (v.icon === 'project' ? 'project' : 'filter') as IconName, count: state.counts[v.id],
        needsRepair: s ? viewNeedsRepair(s, v) : false, // [PROP-12]
        ...(b?.state === 'gone' ? { repairNote: 'the task it showed was deleted forever' } : {}),
        ...(b?.state === 'done' || b?.state === 'trash' ? { finished: { state: b.state, title: b.title } } : {}),
        keys: jumpKey(v.id),
      };
    };
    const user = state.views.filter((v) => !v.is_builtin && v.pinned);
    const groups = state.groups.map((g) => ({ id: g.id, name: g.name, views: user.filter((v) => v.sidebar_group_id === g.id).map(entry) }));
    const ungrouped = user.filter((v) => !v.sidebar_group_id || !state.groups.some((g) => g.id === v.sidebar_group_id)).map(entry);
    return { builtin, groups: [...groups.filter((g) => g.views.length), ...(ungrouped.length ? [{ id: 'saved', name: 'Saved views', views: ungrouped }] : [])] };
  });

  /** [UI-04] "12 tasks", or "3 of 12 tasks" while the quick filter narrows the view ([UI-59]). */
  const countText = computed(() => {
    const tasks = (n: number) => `${n} ${n === 1 ? 'task' : 'tasks'}`;
    const total = state.counts[state.viewId];
    return state.quick?.applied && total !== undefined ? `${state.count} of ${tasks(total)}` : tasks(state.count);
  });

  const header = computed(() => {
    const v = view.value;
    const s = schema.value;
    if (!v || !s) return null;
    const style = v.is_builtin ? BUILTIN_STYLE[builtinKey(v.id) ?? ''] : undefined;
    const [y, m, d] = state.today.split('-').map(Number) as [number, number, number];
    const date = new Date(y, m - 1, d);
    // [UI-04] The date, then how many tasks the view matches (as in the sidebar).
    const subtitle = `${date.toLocaleDateString('en-GB', { weekday: 'long' })}, ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} · ${countText.value}`;
    return { title: v.name, icon: style?.icon ?? ('filter' as IconName), tone: style?.tone, filled: style?.filled, subtitle, summary: filterSummary(v.filter, s.filter, v.group_by) };
  });

  // ---------------------------------------------------------------- commands

  function toast(message: string, action?: string) {
    state.toast = action ? { message, action } : { message };
    const current = state.toast;
    setTimeout(() => {
      if (state.toast === current) state.toast = null;
    }, 6000);
  }

  let createdId: string | null = null;
  let createdNote: string | undefined;
  function notify(e: CommandEvent) {
    if (e.type === 'created') {
      createdId = e.id;
      createdNote = e.note;
      if (e.note) toast(e.note, 'Undo'); // [CMD-20]
    }
    else if (e.type === 'drop') {
      const changed = e.results.filter((r) => r.outcome === 'changed');
      const failed = e.results.find((r) => r.outcome === 'failed');
      if (changed.length === 1) {
        const text = dropToastText(changed[0]!.changes, {
          today: state.today,
          titleOf: (id) => schema.value?.filter.tasks?.titleOf(id),
          labelOf: (field, value) => schema.value?.properties.find((p) => p.key === field)?.options.find((x) => x.id === value)?.label,
        });
        toast(text.replace(/ · Undo$/, ''), 'Undo');
      } else if (changed.length > 1) toast(`${changed.length} tasks moved to ${e.viewName}`, 'Undo');
      else toast(failed?.message ?? `Already in ${e.viewName}`);
    } else if (e.type === 'undoable') toast(e.label, 'Undo');
    else if (e.type === 'export') {
      o.download?.(`${APP_DISPLAY_NAME.toLowerCase().replace(/\s+/g, '-')}-export-${state.today}.json`, JSON.stringify(e.file, null, 2)); // [EXP-01]
      toast('Exported all data');
    } else if (e.type === 'imported') toast(importToastText(e)); // [EXP-06]
  }

  const isEditing = () => state.editingId !== null || isTextFocused();
  const isTextFocused = () => {
    const el = document.activeElement;
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
  };

  const ui: UiActions = {
    openPalette: () => openPicker('palette'),
    moveSelection: (delta, extend) => (state.screen === 'trash' ? moveInTrash(delta) : moveSelection(delta, extend)),
    openDetail: () => {
      state.detailOpen = true;
    },
    // [CMD-24] Esc: the picker, the rename, the pane; with nothing open, the selection.
    closeDetail: () => {
      if (state.screen === 'trash') closeScreen(); // [CMD-32]
      else if (state.picker) state.picker = null;
      else if (state.editingId) state.editingId = null;
      else if (state.detailOpen) state.detailOpen = false;
      else if (state.helpPane) state.helpPane = null;
      else state.selection = [];
    },
    selectAll: () => {
      state.selection = [...new Set(navigable.value.map(taskOfKey))];
    },
    openQuickFilter: () => {
      state.quick = state.quick ? { ...state.quick, focus: state.quick.focus + 1 } : { text: '', applied: null, note: null, why: null, focus: 1 };
    },
    setExpanded: (expanded) => setExpanded(expanded),
    // [UI-69] The row editor, with the task's own fields as tints ([UI-70]).
    startRename: () => {
      const id = state.selection[0] ?? null;
      const row = id ? state.rows.get(id) : undefined;
      state.editOwn = row ? ownTints(row, schema.value?.properties ?? [], state.today) : [];
      state.editingId = id;
      void tagUsage(core).then((u) => (state.tags = u.map((x) => x.tag))); // [CMD-43] for completing `#`
    },
    // P (priority) arrives with a fixed property: go straight to its values.
    openPicker: (kind, key) => (kind === 'property' && key ? openPicker('property-value', key) : openPicker(kind)),
    editFilter: () => openViewEditor(state.viewId, 'text'), // `/`: the filter as text
    jumpToPinnedView: async (n) => {
      const v = state.views.filter((x) => x.pinned)[n - 1];
      if (v) await selectView(v.id);
    },
    showShortcuts: () => openHelp('keys'), // [UI-60]
    openHelp: (page) => openHelp(page),
    openTrash: () => openTrash(),
    showFilterSyntax: () => {
      state.detailOpen = false;
      state.helpPane = 'syntax';
    },
    promptNewTask: (kind) => startEntry(kind),
    openViewEditor: (viewId, tab) => openViewEditor(viewId, tab),
    openSettings: (section) => openSettings(section),
    pickSidebarGroup: () => openPicker('pin-group'),
    showTag: (tag) => showTag(tag),
    askCompleteSubtasks: (question) => void (state.ask = question),
  };

  const context = (selection: readonly string[] = state.selection, onView: View | undefined = view.value): CommandContext => {
    const branch = onView && schema.value ? viewBranch(schema.value, onView) : null; // [VIEW-17]
    return {
      core,
      undo,
      selection: state.screen === 'trash' ? [] : [...selection], // [CMD-32] the list's selection isn't what the Trash acts on
      ...(onView ? { view: onView } : {}),
      ...(branch ? { branch } : {}),
      editing: isEditing(),
      ...(state.screen === 'trash' ? { trash: { selected: state.trash.selected } } : {}), // [CMD-32]
      ui,
      schema: async () => schema.value ?? loadSchema(core),
      notify,
    };
  };

  // UI state is persisted without waiting: it never blocks a command (and Evolu doesn't always
  // report completion for local-only tables).
  const run = (id: string, args?: unknown): Promise<void> => enqueue(() => runNow(id, args), id);

  /** [CMD-44] Saves the row editor's changes to that task, whatever is selected by the time it runs. */
  const saveRowEdit = (id: string, edit: RowEdit): Promise<void> => enqueue(() => runNow('task.rename', edit, false, [id]), 'task.rename');

  /**
   * Queues a key press. It is resolved to a command when its turn comes, against the state the
   * earlier keys left behind (a queued ↓ changes what Enter means).
   */
  function runKey(keys: string): Promise<void> {
    return enqueue(() => {
      // A key pressed while a picker was opening belongs to the picker, not the list.
      if (state.picker || state.editingId || state.entry || state.ask) return;
      const command = registry.commandForKeys(keys, context());
      if (command && state.screen === 'trash' && !TRASH_KEYS(command.id)) return; // [CMD-32] only the Trash's keys there
      return command ? runNow(command.id) : undefined;
    }, `Key ${keys}`);
  }


  async function runNow(id: string, args?: unknown, rethrow = false, selection?: readonly string[], onView?: View) {
    // A command for the list (from the palette or a key) first goes back to it from the Trash or Help.
    if ((state.screen === 'trash' || state.screen === 'help') && !staysOnScreen(id)) closeScreen();
    const matchedBefore = lingersAfterEdit(id, args) ? matchedInView() : [];
    const viewBefore = state.viewId;
    try {
      const before = undo.version; // not nextUndo: two commands in a row can share a label
      await registry.run(id, onView ? context([], onView) : context(selection), args);
      if (matchedBefore.length && state.viewId === viewBefore && undo.version !== before) await lingerIfLeft(matchedBefore); // [UI-46]
      // Refresh right away after data changes (the live query would catch them too, a moment later).
      const changedData = id === 'edit.undo' || id === 'edit.redo' || undo.version !== before || createdId !== null;
      // [CMD-29] Move the entry row below the new task now, so the refresh draws both at once; until
      // the new row is in the list the entry row keeps exactly its old spot.
      if (createdId && submittedEntry && state.entry && state.entry === submittedEntry) {
        const p = state.entry.parent;
        const was = entryRow.value;
        state.entry = { parent: p, place: placeFor(p, { after: createdId }), fallback: was ? { key: was.anchorKey, depth: was.depth } : null, previous: createdId };
      }
      if (changedData) await refresh();
      if (createdId) {
        const created = createdId;
        createdId = null;
        if (state.views.some((v) => v.id === created)) await selectView(created); // a new or pinned view
        else {
          await lingerIfElsewhere(created, createdNote);
          await loadRows([created]);
          // [CMD-19] A collapsed parent opens to show its new subtask.
          const parent = state.rows.get(created)?.parent_id as string | null | undefined;
          if (parent && state.collapsed.delete(parent)) void o.localState.set('collapsed', [...state.collapsed]);
          // [CMD-27] During entry the next row opens below the new task, unless the row was moved
          // meanwhile (a fast Tab or ⇧Tab); the selection stays put.
          if (submittedEntry) {
            submittedEntry = null; // created from the entry row: never select it, even if the entry ended meanwhile
          } else select(created, 'replace');
        }
        createdNote = undefined;
      }
    } catch (e) {
      if (rethrow) throw e;
      toast(problemOf(e, id)); // [UI-73]
    }
  }

  /**
   * ADR 053: a command and what follows it (`after`, on success) in one job, so no key runs between
   * them. With `field`, a form shows the command's error under its field (null when it ran), not a toast.
   */
  function runThen(id: string, args: unknown, o: { after?: () => unknown; field?: (problem: string | null) => void }): Promise<void> {
    return enqueue(async () => {
      try {
        await runNow(id, args, o.field !== undefined);
      } catch (e) {
        o.field?.(problemOf(e, id)); // only a form's run rethrows
        return;
      }
      o.field?.(null);
      await o.after?.();
    }, id);
  }

  // ---------------------------------------------------------------- selection and view

  /**
   * The row key for a task id or key ([FILT-14]: a parent can have a row in several date groups):
   * the key itself, the active row if it's a copy of that task, else the task's first row.
   */
  function keyFor(idOrKey: string): string {
    const keys = navigable.value;
    if (keys.includes(idOrKey)) return idOrKey;
    if (state.activeId && taskOfKey(state.activeId) === idOrKey) return state.activeId;
    return keys.find((k) => taskOfKey(k) === idOrKey) ?? idOrKey;
  }

  /** Selects a row by key (or a task by id); the selection itself holds task ids. */
  function select(idOrKey: string, mode: 'replace' | 'extend' | 'toggle') {
    const key = keyFor(idOrKey);
    state.activeId = key;
    const id = taskOfKey(key);
    if (id === null) {
      state.selection = [];
      return;
    }
    if (mode === 'toggle') state.selection = state.selection.includes(id) ? state.selection.filter((x) => x !== id) : [...state.selection, id];
    else if (mode === 'extend' && state.anchor) {
      const keys = navigable.value;
      const [a, b] = [keys.indexOf(state.anchor), keys.indexOf(key)].sort((x, y) => x - y) as [number, number];
      state.selection = a >= 0 ? [...new Set(keys.slice(a, b + 1).map((k) => taskOfKey(k) as string))] : [id];
    } else {
      state.selection = [id];
      state.anchor = key;
    }
  }

  // ---------------------------------------------------------------- continuous entry ([CMD-27], [UI-52])

  const rowOf = (id: string | null) => (id ? listRows.value.findIndex((r) => r.kind === 'task' && r.key === keyFor(id)) : -1);
  /** The index of the last row in a row's subtree. */
  function subtreeEnd(i: number): number {
    const row = listRows.value[i];
    if (!row || row.kind !== 'task') return i;
    let end = i;
    while (true) {
      const next = listRows.value[end + 1];
      if (!next || next.kind !== 'task' || next.depth <= row.depth) return end;
      end++;
    }
  }
  const expand = (id: string) => {
    if (state.collapsed.delete(id)) void o.localState.set('collapsed', [...state.collapsed]);
  };

  /** [VIEW-11] Whether the view's sort orders this level (the top level, or subtasks too). */
  function levelSorted(parent: string | null): boolean {
    const sort = view.value?.sort;
    if (sort?.kind !== 'fields') return false;
    return parent === null || view.value?.hierarchy_mode === 'flat' || sort.subtasks !== false;
  }
  /**
   * [CMD-29] Where the entry row goes on a level: where the view's sort will put a new task if it
   * sorts that level (the top for "created/updated, newest first", else the end), otherwise `manual`.
   */
  function placeFor(parent: string | null, manual: 'first' | 'last' | { after: string }): 'first' | 'last' | { after: string } {
    if (!levelSorted(parent)) return manual;
    const sort = view.value?.sort;
    const first = sort?.kind === 'fields' ? sort.fields[0] : undefined;
    return first && ['created_at', 'updated_at'].includes(first.field) && first.dir === 'desc' ? 'first' : 'last';
  }
  const parentOf = (id: string) => (state.rows.get(id)?.parent_id as string | null | undefined) ?? null;

  function startEntry(kind: 'task' | 'below' | 'subtask') {
    // [CMD-43] Existing tags, for completing `#` in the entry row.
    void tagUsage(core).then((u) => (state.tags = u.map((x) => x.tag)));
    const one = state.selection.length === 1 ? (state.selection[0] as string) : null;
    if (kind === 'subtask' && one) {
      expand(one);
      state.entry = { parent: one, place: placeFor(one, 'first'), fallback: null }; // [CMD-19] directly below the parent
    } else if (kind === 'below' && one) {
      const parent = parentOf(one);
      state.entry = { parent, place: placeFor(parent, { after: one }), fallback: null };
    } else state.entry = { parent: null, place: placeFor(null, 'last'), fallback: null };
  }

  /** [CMD-36] What the entry row's quick entry needs. */
  const quickEntry = computed(() => ({ properties: schema.value?.properties ?? [], tags: state.tags, today: state.today }));

  /** Where the entry row is drawn: after which row, and at what indent. */
  const entryRow = computed(() => {
    const e = state.entry;
    if (!e) return null;
    const rows = listRows.value;
    const lastKey = rows.at(-1)?.key ?? null;
    const at = (anchorKey: string | null, depth: number) => ({ anchorKey, depth, placeholder: depth > 0 ? 'New subtask' : 'New task' });
    const fallback = () => {
      const f = e.fallback;
      if (f && (f.key === null || rows.some((r) => r.key === f.key))) return at(f.key, f.depth);
      return at(lastKey, (rows.find((r) => r.key === lastKey) as { depth?: number } | undefined)?.depth ?? 0);
    };
    if (typeof e.place === 'object') {
      const i = rowOf(e.place.after);
      const row = rows[i];
      return row?.kind === 'task' ? at(rows[subtreeEnd(i)]?.key ?? null, row.depth) : fallback();
    }
    if (e.parent === null) return e.place === 'first' ? at(null, 0) : at(lastKey, 0);
    const i = rowOf(e.parent);
    const row = rows[i];
    if (row?.kind !== 'task') return fallback();
    return at(e.place === 'first' ? row.key : rows[subtreeEnd(i)]?.key ?? null, row.depth + 1);
  });

  /** The entry row as it was when its last title was submitted ([CMD-27]). */
  let submittedEntry: typeof state.entry = null;
  const entry = {
    /**
     * Enter with a title: create it where the row is; the next row opens where the next one will go.
     * Queued like Tab, so the row's place is read after the keys before it (Enter, Tab, Enter typed
     * fast makes a subtask).
     */
    submit(title: string, values?: QuickValues) {
      const t = title.trim();
      if (!t) return Promise.resolve();
      const typed = values ? { values } : {}; // [CMD-36] fields typed with the title
      return enqueue(() => {
        const e = state.entry;
        if (!e) return;
        submittedEntry = e;
        if (typeof e.place === 'object') return runNow('task.newBelow', { title: t, ...typed }, false, [e.place.after]);
        if (e.parent !== null) return runNow('task.newSubtask', { title: t, position: e.place, ...typed }, false, [e.parent]);
        return runNow('task.new', { title: t, position: e.place, ...typed }, false, []);
      }, 'task.new');
    },
    /**
     * Tab: become a subtask of the task just above the entry row at the same level. Queued behind
     * any task still being created, so a fast Tab applies to the row's new place.
     */
    indent() {
      return enqueue(() => {
        const at = entryRow.value;
        if (!state.entry || !at) return;
        const rows = listRows.value;
        // The task just entered on this level (below the row in a newest-first level), else the one above.
        let above: string | null = state.entry.previous ?? null;
        for (let j = above ? -1 : rows.findIndex((r) => r.key === at.anchorKey); j >= 0; j--) {
          const r = rows[j];
          if (r?.kind !== 'task') break; // a date heading: nothing above in this group
          if (r.depth < at.depth) break;
          if (r.depth === at.depth) {
            above = r.id;
            break;
          }
        }
        if (!above) return;
        expand(above);
        state.entry = { parent: above, place: placeFor(above, 'last'), fallback: null };
      }, 'Indent the new task');
    },
    /** ⇧Tab: move out one level, below the current parent. */
    outdent() {
      return enqueue(() => {
        const e = state.entry;
        const parent = e ? (typeof e.place === 'object' ? parentOf(e.place.after) : e.parent) : null;
        if (!e || parent === null) return;
        const grand = parentOf(parent);
        state.entry = { parent: grand, place: placeFor(grand, { after: parent }), fallback: null, previous: parent };
      }, 'Outdent the new task');
    },
    /**
     * Enter (ADR 026), Esc, Enter on an empty row, or a click elsewhere (keeping a typed title).
     * Queued, so keys pressed right after apply once the entry is over.
     */
    end(title = '', values?: QuickValues) {
      if (title.trim()) void entry.submit(title, values); // queued; a failure is reported by the queue
      return enqueue(() => {
        state.entry = null;
      }, 'End the new task');
    },
  };

  /** [UI-50] A right-click selects the row, unless it's already part of the selection. */
  function onRowContext(key: string) {
    if (!state.selection.includes(taskOfKey(key))) select(key, 'replace');
    else state.activeId = key;
  }

  /** [UI-50] The right-click menu: commands from the registry, with their keys. */
  const contextMenu = computed(() => {
    const item = (id: string, label?: string, separator = false) => {
      const keys = registry.get(id)?.keys?.[0]?.keys;
      return { id, label: label ?? registry.get(id)?.title ?? id, ...(keys ? { keys: formatKeys(keys, o.platform) } : {}), ...(separator ? { separator } : {}) };
    };
    const n = state.selection.length;
    if (n > 1) return [item('task.moveTo'), item('task.delete', `Delete ${n} tasks`, true)];
    if (n === 1) return [item('task.newSubtask'), item('task.moveTo'), item('task.pinAsView'), item('task.delete', undefined, true)];
    return [];
  });

  /** [UI-57] A right-click on a sidebar view opens it; the menu then acts on the open view. */
  function onViewContext(id: string) {
    if (id !== state.viewId) post(() => selectView(id), 'Open the view'); // ADR 053
  }

  /** [UI-57] The sidebar's right-click menu for the open view, from the registry. */
  const viewMenu = computed(() => {
    const ctx = context([]);
    const ids = registry.available(ctx).map((c) => c.id);
    const item = (id: string, separator = false) => ({ id, label: registry.get(id)?.title ?? id, ...(separator ? { separator } : {}) });
    const items = ['view.edit', 'view.reset', 'view.unpin'].filter((id) => ids.includes(id)).map((id) => item(id));
    return ids.includes('view.delete') ? [...items, item('view.delete', true)] : items;
  });

  function moveSelection(delta: number, extend: boolean) {
    const ids = navigable.value;
    if (!ids.length) return;
    const i = state.activeId ? ids.indexOf(state.activeId) : -1;
    const next = ids[Math.max(0, Math.min(ids.length - 1, i === -1 ? (delta > 0 ? 0 : ids.length - 1) : i + delta))] as string;
    select(next, extend ? 'extend' : 'replace');
  }

  async function setExpanded(expanded: boolean) {
    const key = state.activeId;
    if (!key) return;
    const id = taskOfKey(key);
    if (expanded) state.collapsed.delete(id);
    else state.collapsed.add(id);
    void o.localState.set('collapsed', [...state.collapsed]);
  }

  /**
   * [UI-67] A view clicked in the sidebar: its list, in place of any open screen. An editor with
   * unsaved changes asks first (`editor.leaving`).
   */
  const openFromSidebar = (id: string) => enqueue(async () => { // ADR 053: a key pressed after it acts on the new view
    if (state.screen === 'editor' && state.editor?.dirty) {
      state.editor.leaving = id;
      return;
    }
    if (state.screen !== 'list') {
      state.editor = null;
      state.screen = 'list';
      state.trash.selected = null;
    }
    await selectView(id);
  }, 'Open the view');

  /** [UI-67] The editor's answer to "Discard your changes?". */
  const editorLeave = {
    stay: () => {
      if (state.editor) state.editor.leaving = null;
    },
    discard: () => enqueue(async () => {
      const id = state.editor?.leaving;
      if (!id) return;
      state.editor = null;
      state.screen = 'list';
      await selectView(id);
    }, 'Open the view'),
    dirty: (dirty: boolean) => {
      if (state.editor) state.editor.dirty = dirty;
    },
  };

  async function selectView(id: string) {
    if (state.screen === 'trash' || state.screen === 'help') closeScreen();
    state.quick = null; // [UI-59] leaving the view clears the quick filter
    state.viewId = id;
    state.selection = [];
    state.activeId = null;
    state.anchor = null;
    countdowns.stopAll(); // [UI-17] leaving the view ends every countdown
    void o.localState.set('lastView', id);
    await loadOutline();
  }

  /** [UI-66] A tag's tasks: All tasks quick-filtered to the tag, or the open view when All tasks is gone. */
  async function showTag(tag: string) {
    const s = schema.value;
    if (!s) return;
    leaveList();
    state.screen = 'list';
    state.trash.selected = null;
    const all = builtinViewId(core, 'all');
    if (state.views.some((v) => v.id === all) && state.viewId !== all) await selectView(all);
    // Set directly, not through quick.type: this runs inside a command's job, and code inside a job never enqueues (ADR 053).
    const applied: Filter = { field: 'tags', op: 'contains', value: tag };
    // The keys stay with the list: the field doesn't take the focus (0).
    state.quick = { text: formatFilter(applied, s.filter), applied, note: null, why: null, focus: state.quick?.focus ?? 0 }; // `#work`
    await loadOutline();
  }

  // ---------------------------------------------------------------- pickers

  async function openPicker(kind: PickerKind, key?: string) {
    const ctx = context();
    if (kind === 'palette') {
      state.pickerTasks = (await o.storage.query<{ id: string; title: string }>({ sql: 'SELECT id, title FROM task WHERE isDeleted IS NOT 1 ORDER BY title LIMIT 5000', params: [] }));
    } else if (kind === 'move') {
      const targets = await moveToTargets(ctx);
      state.pickerTasks = targets.tasks;
      state.pickerViews = targets.views;
    } else if (kind === 'tags' || kind === 'show-tag') {
      state.tags = (await tagUsage(core)).map((u) => u.tag); // the tags of tasks outside the Trash
    } else if (['do_date', 'due_date', 'deadline', 'property-value'].includes(kind)) {
      state.settings.weekStart = await weekStart(core); // the calendar's first day ([UI-47])
    }
    state.picker = key ? { kind, key } : { kind };
  }

  /** Opens the picker for a detail-pane field (opening a picker changes nothing by itself). */
  async function pickField(kind: 'do_date' | 'due_date' | 'deadline' | 'tags' | 'property', key?: string) {
    if (kind === 'property' && key) await openPicker('property-value', key);
    else if (kind !== 'property') await openPicker(kind);
  }

  const detailTask = computed(() => (state.selection.length === 1 ? state.rows.get(state.selection[0] as string) : undefined));
  /** The loaded rows of the selection (one or several). */
  const selectedRows = computed(() => state.selection.flatMap((id) => { const r = state.rows.get(id); return r ? [r] : []; }));
  /** [CMD-25] Items every selected task has (tags, multi-select options): shown checked. */
  const sharedValues = (valuesOf: (r: TaskRow) => readonly string[]) => {
    const [first, ...rest] = selectedRows.value;
    return new Set(first ? valuesOf(first).filter((v) => rest.every((r) => valuesOf(r).includes(v))) : []);
  };

  function pickerProps() {
    const p = state.picker;
    const s = schema.value;
    if (!p || !s) return null;
    const task = detailTask.value;
    const dateItems = (): PickerItem[] => [
      { value: state.today, label: 'Today', hint: formatDayDate(state.today, state.today) },
      { value: parseDateInput('tomorrow', state.today) as string, label: 'Tomorrow' },
      { value: parseDateInput('next monday', state.today) as string, label: 'Next week' },
      { value: 'clear', label: 'Clear' },
    ];
    const calendar = (value: unknown) => ({ value: typeof value === 'string' ? value : null, today: state.today, weekStart: state.settings.weekStart }); // [UI-47]
    const dateExtra = (q: string): PickerItem[] => {
      if (!q.trim()) return [];
      const d = parseDateInput(q, state.today);
      return d ? [{ value: d, label: formatDayDate(d, state.today), hint: q }] : [];
    };
    switch (p.kind) {
      case 'pin-group':
        return {
          title: 'Pin as view', placeholder: 'Sidebar group, or a new group name',
          items: [...state.groups.map((g) => ({ value: `group:${g.id}`, label: g.name })), { value: 'group:', label: 'No group (Saved views)' }],
          extra: (q: string) => (q.trim() && !state.groups.some((g) => g.name.toLowerCase() === q.trim().toLowerCase())
            ? [{ value: `new:${q.trim()}`, label: `New group “${q.trim()}”` }]
            : []),
        };
      case 'palette':
        return {
          title: 'Command palette', placeholder: 'Find tasks, views and commands',
          items: [
            // [CMD-31] Commands that run as they are; views and tasks once something typed matches them.
            ...registry.forPalette(context()).map((c) => ({
              value: `cmd:${c.id}`, label: c.title, group: 'Commands', ...(c.keys?.[0] ? { hint: formatKeys(c.keys[0].keys, o.platform) } : {}),
            })),
            ...state.views.map((v) => {
              const keys = jumpKey(v.id);
              return { value: `view:${v.id}`, label: v.name, group: 'Views', searchOnly: true, ...(keys ? { hint: keys } : {}) };
            }),
            ...state.pickerTasks.map((t) => ({ value: `task:${t.id}`, label: t.title, group: 'Tasks', searchOnly: true })),
          ],
        };
      case 'do_date':
      case 'due_date':
      case 'deadline':
        return {
          title: { do_date: 'Do date', due_date: 'Due date', deadline: 'Deadline' }[p.kind], placeholder: 'tmrw, next fri, oct 5…', items: dateItems(), extra: dateExtra,
          calendar: calendar(task?.[p.kind]),
        };
      case 'tags': {
        const current = sharedValues((r) => (r.tags as string[] | undefined) ?? []);
        const any = new Set(selectedRows.value.flatMap((r) => (r.tags as string[] | undefined) ?? []));
        const tags = [...new Set([...state.tags, ...any])];
        // [CMD-34] Existing tags first, best match first; several words at once.
        return { title: 'Tags', placeholder: 'Add or remove tags: work, home…', multi: true, items: [], search: (q: string) => tagPickerItems(q, tags, current) };
      }
      case 'show-tag': // [CMD-35]
        return { title: 'Show tag…', placeholder: 'Tag', items: state.tags.map((t) => ({ value: t, label: `#${t}` })) };
      case 'move':
        return {
          title: 'Move to…', placeholder: 'A task to nest under, or a view',
          items: [
            ...state.pickerViews.map((v) => ({ value: `view:${v.id}`, label: v.name, group: 'Views' })),
            { value: 'top', label: 'Top level (no parent)', group: 'Tasks' },
            ...state.pickerTasks.map((t) => ({ value: `task:${t.id}`, label: t.title, group: 'Tasks' })),
          ],
        };
      case 'property':
        return { title: 'Set a property', placeholder: 'Property', items: s.properties.map((x) => ({ value: x.key, label: x.name, hint: x.type })) };
      case 'property-value': {
        const prop = s.properties.find((x) => x.key === p.key);
        if (!prop) return null;
        const value = task?.[prop.key];
        if (prop.type === 'select' || prop.type === 'multi_select') {
          // [CMD-25] Checked only when every selected task has it.
          const selected = sharedValues((r) => { const v = r[prop.key]; return Array.isArray(v) ? (v as string[]) : v ? [String(v)] : []; });
          return {
            title: prop.name, placeholder: prop.name, multi: prop.type === 'multi_select',
            items: [...prop.options.map((x) => ({ value: `opt:${x.id}`, label: x.label, checked: selected.has(x.id) })), { value: 'clear', label: 'Clear' }],
          };
        }
        if (prop.type === 'date') return { title: prop.name, placeholder: 'tmrw, next fri, oct 5…', items: dateItems(), extra: dateExtra, calendar: calendar(value) };
        return {
          title: prop.name, placeholder: prop.type === 'duration' ? '15m, 1h 30m…' : prop.name, items: [{ value: 'clear', label: 'Clear' }],
          extra: (q: string): PickerItem[] => {
            const text = q.trim();
            if (!text) return [];
            // [PROP-20] Text that isn't a duration offers nothing to pick: it must never clear the value.
            if (prop.type === 'duration') {
              const minutes = parseDuration(text);
              return minutes === undefined
                ? [{ value: 'invalid', label: 'Not a duration', hint: '15m, 1h 30m…', disabled: true }]
                : [{ value: `set:${text}`, label: `Set to ${formatDuration(minutes)}` }];
            }
            return [{ value: `set:${text}`, label: `Set to “${text}”` }];
          },
        };
      }
    }
  }

  async function onPick(value: string) {
    const p = state.picker;
    const s = schema.value;
    if (!p || !s) return;
    const [kind, ...rest] = value.split(':');
    const arg = rest.join(':');
    switch (p.kind) {
      case 'pin-group':
        state.picker = null;
        await run('task.pinAsView', kind === 'new' ? { newGroup: arg } : { groupId: arg || null });
        return;
      case 'palette':
        state.picker = null;
        if (kind === 'cmd') await run(arg);
        else if (kind === 'view') await enqueue(() => selectView(arg), 'Open the view');
        else if (kind === 'task') await enqueue(async () => {
          await loadRows([arg]);
          select(arg, 'replace');
          state.detailOpen = true;
        }, 'Open the task');
        return;
      case 'do_date':
      case 'due_date':
      case 'deadline':
        state.picker = null;
        await run({ do_date: 'task.setDoDate', due_date: 'task.setDueDate', deadline: 'task.setDeadline' }[p.kind], { date: value === 'clear' ? null : value });
        return;
      case 'tags':
        if (kind === 'tag') await run('task.setTags', { toggle: arg }); // [CMD-25] for one task or several
        else if (kind === 'add') await run('task.setTags', { add: JSON.parse(arg) as string[] }); // [CMD-34]
        return;
      case 'show-tag':
        state.picker = null;
        await run('tag.show', { tag: value }); // [CMD-35]
        return;
      case 'move':
        state.picker = null;
        await run('task.moveTo', kind === 'view' ? { view: arg } : kind === 'top' ? { task: null } : { task: arg });
        return;
      case 'property':
        state.picker = { kind: 'property-value', key: value };
        return;
      case 'property-value': {
        const prop = s.properties.find((x) => x.key === p.key);
        if (!prop) return;
        let next: unknown;
        if (value === 'clear') next = null;
        else if (kind === 'opt' && prop.type === 'multi_select') {
          await run('task.setProperty', { key: prop.key, toggle: arg }); // [CMD-25]
          return;
        } else if (kind === 'opt') next = arg;
        else if (prop.type === 'duration') {
          next = parseDuration(arg); // [PROP-20]
          if (next === undefined) return;
        } else if (prop.type === 'number') next = Number(arg);
        else if (prop.type === 'date') next = value;
        else next = arg;
        if (prop.type !== 'multi_select') state.picker = null;
        await run(prop.key === 'priority' ? 'task.setPriority' : 'task.setProperty', { key: prop.key, value: next });
        return;
      }
    }
  }

  // ---------------------------------------------------------------- tasks that stop matching ([UI-17], [UI-42])

  const lingerMs = o.lingerMs ?? LINGER_MS; // [UI-17] one definition, in @cinnabar/ui
  const countdowns = lingerTimers(state.lingering, { ms: lingerMs, now: timerNow, expired: expireLinger });
  const stopLinger = countdowns.stop;

  /** Which of these tasks match a filter (in SQL, so lingering rows don't count as matches). */
  async function matchingOf(filter: View['filter'], ids: readonly string[]): Promise<Set<string>> {
    const s = schema.value;
    if (!s || !ids.length) return new Set();
    const c = compileFilter(filter, s.compile);
    const rows = await o.storage.query<{ id: string }>({
      sql: `${withTasksView(core, s)} SELECT id FROM tasks_v WHERE ${c.sql} AND id IN (${ids.map(() => '?').join(', ')})`,
      params: [...c.params, ...ids],
    });
    return new Set(rows.map((r) => r.id));
  }

  /** [CMD-33] The tasks' statuses now (rows load lazily, so `state.rows` may not hold them). */
  const statusesOf = async (s: Schema, ids: readonly string[]) => new Map((await queryTasks(core, s, { ids: [...ids] })).map((r) => [r.id, String(r.status)]));

  /**
   * Drops tasks that match again (reopened, undone, edited) or no longer exist, and, [CMD-33], those
   * completed or reopened since they started to leave: they go at once, so the outline is drawn again.
   */
  async function pruneLingering() {
    const v = view.value;
    const s = schema.value;
    if (!state.lingering.size || !v || !s) return;
    const ids = [...state.lingering.keys()];
    const changed = statusChanged(state.lingering, await statusesOf(s, ids));
    changed.forEach(stopLinger);
    if (changed.length) await loadOutline();
    if (viewNeedsRepair(s, v)) return; // [PROP-18]
    const matching = await matchingOf(shownFilter(v), ids);
    const present = new Set(state.outline.map((i) => i.id));
    for (const id of ids) if (matching.has(id) || !present.has(id)) stopLinger(id);
  }

  /**
   * [UI-42] Where tasks that left this view went: the first other view in sidebar order that each
   * matches, with its do date if it has one, or "no view".
   */
  async function destinationsOf(ids: readonly string[]): Promise<Map<string, string>> {
    const s = schema.value;
    const out = new Map<string, string>();
    if (!s) return out;
    const order = [...sidebar.value.builtin.map((b) => b.id), ...sidebar.value.groups.flatMap((g) => g.views.map((x) => x.id))];
    const doDates = new Map((await queryTasks(core, s, { ids: [...ids] })).map((r) => [r.id, r.do_date as string | null | undefined]));
    let left = [...ids];
    const v = view.value;
    if (v && state.quick?.applied) { // [UI-59] still in this view, only narrowed away
      const hidden = viewNeedsRepair(s, v) ? new Set<string>() : await matchingOf(v.filter, left); // [PROP-18]
      for (const id of hidden) out.set(id, 'hidden by the quick filter');
      left = left.filter((id) => !hidden.has(id));
    }
    for (const viewId of order) {
      const target = state.views.find((x) => x.id === viewId);
      if (!target || viewId === state.viewId || !left.length || viewNeedsRepair(s, target)) continue; // [PROP-18] skip a view that needs repair
      const matching = await matchingOf(target.filter, left);
      for (const id of matching) {
        const doDate = doDates.get(id);
        out.set(id, doDate ? `${target.name} · ${formatDayDate(doDate, state.today)}` : target.name);
      }
      left = left.filter((id) => !matching.has(id));
    }
    for (const id of left) out.set(id, 'no view');
    return out;
  }

  /** [UI-42] A new task that doesn't match this view stays, marked with where it went. */
  async function lingerIfElsewhere(id: string, note: string | undefined) {
    const v = view.value;
    if (!v || !schema.value || (await matchingOf(shownFilter(v), [id])).has(id)) return;
    const destination = (await destinationsOf([id])).get(id) ?? 'no view';
    state.lingering.set(id, { destination, status: 'open', startedAt: null, ...(note ? { announced: true } : {}) }); // a new task is open
    await loadOutline();
  }

  /**
   * [UI-46] Edits made in the view linger; moving a task to another view, deleting it, creating
   * or completing one (handled on their own), undo and view or settings changes don't.
   */
  function lingersAfterEdit(id: string, args: unknown): boolean {
    if (!id.startsWith('task.') || ['task.new', 'task.newBelow', 'task.newSubtask', 'task.toggleComplete', 'task.delete', 'task.pinAsView'].includes(id)) return false;
    return !(id === 'task.moveTo' && typeof args === 'object' && args !== null && 'view' in args);
  }

  /** The tasks the view shows as matches, done ones included when it lists them (not lingering ones). */
  const matchedInView = () => state.outline.filter((i) => i.kind === 'task' && i.matched && !state.lingering.has(i.id)).map((i) => i.id);

  /** [UI-46] Of the tasks that matched before an edit, those that no longer do stay, marked with where they went. */
  async function lingerIfLeft(ids: readonly string[]) {
    const v = view.value;
    const s = schema.value;
    if (!v || !s || viewNeedsRepair(s, v)) return; // [PROP-18]
    const matching = await matchingOf(shownFilter(v), ids);
    const left = ids.filter((id) => !matching.has(id));
    if (!left.length) return;
    const destinations = await destinationsOf(left);
    const statuses = await statusesOf(s, left); // the edit left them unchanged (completing never lingers)
    const groupOf = new Map(state.outline.map((i) => [i.id, i.groupValue] as const)); // where it's drawn now
    for (const id of left) {
      const group = groupOf.get(id);
      state.lingering.set(id, { destination: destinations.get(id) ?? 'no view', status: statuses.get(id) ?? 'open' /* gone meanwhile (another device): pruned as gone */, startedAt: null, announced: true, ...(group !== undefined ? { group } : {}) });
    }
  }

  function expireLinger(entry: Linger) {
    if (!entry.announced) toast(`Added to ${entry.destination}`);
    post(() => loadOutline(), 'Show the list'); // ADR 053
  }

  /**
   * [UI-17] Countdowns pause only while the task is being edited: renamed, or selected while a
   * picker is open or a text field has focus. They restart from full.
   */
  function syncLingerTimers() {
    // Read focus directly too: removing a focused input (a picker closing) doesn't always fire focusout.
    state.textFocused = isTextFocused();
    countdowns.sync((id) => state.editingId === id || (state.selection.includes(id) && (state.picker !== null || state.textFocused)));
  }
  watch(() => [[...state.lingering.keys()].join(), state.selection.join(), state.editingId, state.picker, state.textFocused], syncLingerTimers, { flush: 'post' });
  // [UI-60] Opening a task's details replaces a help page in the pane.
  watch(() => state.detailOpen, (open) => {
    if (open) state.helpPane = null;
  });
  const onFocusChange = () => {
    state.textFocused = isTextFocused();
  };
  document.addEventListener('focusin', onFocusChange);
  document.addEventListener('focusout', () => setTimeout(onFocusChange));

  // ---------------------------------------------------------------- dragging ([UI-18], [UI-19])

  const changesText = (changes: Parameters<typeof dropToastText>[0]) =>
    dropToastText(changes, {
      today: state.today,
      titleOf: (id) => schema.value?.filter.tasks?.titleOf(id),
      labelOf: (field, value) => schema.value?.properties.find((p) => p.key === field)?.options.find((x) => x.id === value)?.label,
    }).replace(/ · Undo$/, '');

  /** What dropping the first dragged task on each sidebar view would do (the same rules as a drop). */
  function dropTargets(ids: string[]): Record<string, { ok: boolean; text: string }> {
    const s = schema.value;
    const row = state.rows.get(ids[0] ?? '');
    const out: Record<string, { ok: boolean; text: string }> = {};
    if (!s || !row) return out;
    for (const v of state.views) {
      if (!isDropTarget(core, s, v)) {
        out[v.id] = { ok: false, text: '' };
        continue;
      }
      const raw = JSON.stringify(v.filter).includes('"sql"');
      const plan = planViewRules(s, v, row, !raw && evaluateFilter(v.filter, row, s.invert));
      out[v.id] = !plan.ok
        ? { ok: false, text: '' }
        : { ok: true, text: plan.alreadyMatches ? `Already in ${v.name}: nothing changes.` : `${changesText(plan.changes)}${ids.length > 1 ? ` (for each of ${ids.length} tasks)` : ''}` };
    }
    return out;
  }

  function startDrag(id: string, x: number, y: number) {
    state.entry = null; // [CMD-27] a drag ends the entry
    if (!state.selection.includes(id)) select(id, 'replace');
    const ids = [...new Set(navigable.value.map(taskOfKey))].filter((x): x is string => x !== null && state.selection.includes(x));
    const origin = listRows.value.find((r) => r.kind === 'task' && r.id === id);
    state.drag = {
      ids, rows: draggedSubtree(listRows.value, ids), originDepth: origin?.kind === 'task' ? origin.depth : 0, startX: x, x, y,
      over: null, targets: dropTargets(ids),
    };
  }

  /** The pointer moved: over a sidebar view (its link's box), over the list (gap and row), or elsewhere. */
  function dragOver(x: number, y: number, target: { viewId: string; x: number; y: number } | { gap: number; hovered: number; indent: number } | null) {
    const d = state.drag;
    if (!d) return;
    d.x = x;
    d.y = y;
    if (!target) d.over = null;
    else if ('viewId' in target) d.over = d.targets[target.viewId]?.ok ? { kind: 'view', ...target } : null;
    else {
      const drop = listDropAt(listRows.value, {
        gap: target.gap, hovered: target.hovered, depth: d.originDepth + Math.round((x - d.startX) / target.indent),
        manual: view.value?.sort.kind !== 'fields', dragged: d.rows, // [TREE-06]
      });
      d.over = drop ? { kind: 'list', drop } : null;
    }
  }

  async function endDrag() {
    const d = state.drag;
    state.drag = null;
    if (!d?.over) return;
    if (d.over.kind === 'list') {
      const { targetId, placement } = d.over.drop;
      await run('task.dropOnTask', { taskIds: d.ids, targetId, placement });
    } else {
      state.selection = d.ids;
      await run('task.moveTo', { view: d.over.viewId }); // [DROP-01] the same path as "Move to…"
    }
  }

  function cancelDrag() {
    state.drag = null;
  }

  const dragView = computed(() => {
    const d = state.drag;
    if (!d) return null;
    const first = d.ids[0] ?? '';
    const data = rowData.value.get(first);
    const over = d.over;
    const parentTitle = over?.kind === 'list' && over.drop.parentId ? (schema.value?.filter.tasks?.titleOf(over.drop.parentId) ?? '') : null;
    const key = (id: string) => {
      const k = registry.all().find((c) => c.id === id)?.keys?.[0];
      return k ? formatKeys(k.keys, o.platform) : '';
    };
    const hint = over?.kind === 'list'
      ? [
          { text: over.drop.parentId ? 'Nest under' : 'Move to the top level' },
          ...(parentTitle ? [{ text: parentTitle, strong: true, joined: true }] : []),
          { text: view.value?.sort.kind === 'fields' ? 'this view is sorted, so only the parent changes' : 'move left or right to change depth' },
          { text: `keyboard: ${['task.indent', 'task.outdent', 'task.moveUp', 'task.moveDown'].map(key).join(' ')}` },
          { text: 'Esc cancels' },
        ]
      : [{ text: 'Drop on a view to make the task match it' }, { text: 'faded views can’t infer a value' }, { text: 'Esc cancels' }];
    return {
      ghost: { title: data?.title ?? '…', chips: data?.chips ?? [], count: d.ids.length, x: d.x + 12, y: d.y - 20 },
      callout: over?.kind === 'view' ? { text: d.targets[over.viewId]?.text ?? '', x: over.x, y: over.y } : null,
      hint,
      list: { rows: d.rows, line: over?.kind === 'list' ? over.drop.line : null, newParentId: over?.kind === 'list' ? over.drop.parentId : null },
      sidebar: { targets: Object.fromEntries(Object.entries(d.targets).map(([k, v]) => [k, v.ok])), overId: over?.kind === 'view' ? over.viewId : null },
    };
  });

  // ---------------------------------------------------------------- view editor ([UI-20], [UI-21])

  let editorKey = 0;
  let samples: TaskRow[] = [];

  function draftOf(v: View | undefined): ViewDraft {
    return v
      ? {
          name: v.name, filter: v.filter, sort: v.sort, group_by: v.group_by, hierarchy_mode: v.hierarchy_mode,
          // Until a view is edited, it shows the properties marked "show as chip" (as the list does).
          chip_props: v.chip_props.length ? [...v.chip_props] : (schema.value?.properties.filter((p) => p.show_as_chip).map((p) => p.key) ?? []),
          drop_rules: v.drop_rules as ViewDraft['drop_rules'], pinned: v.pinned,
        }
      : {
          name: '', filter: { all: [] }, sort: { kind: 'manual' }, group_by: null, hierarchy_mode: 'context', drop_rules: [], pinned: true,
          chip_props: schema.value?.properties.filter((p) => p.show_as_chip).map((p) => p.key) ?? [],
        };
  }

  /** `returnTo`: the editor was opened from Settings → Views, so Save and Cancel go back there ([UI-58]). */
  async function openViewEditor(viewId: string | null, tab: EditorTab = 'builder', returnTo?: 'settings') {
    const v = viewId ? state.views.find((x) => x.id === viewId) : undefined;
    const ids = await o.storage.query<{ id: string }>({ sql: "SELECT id FROM task WHERE isDeleted IS NOT 1 AND status = 'open' ORDER BY id LIMIT 20", params: [] });
    samples = schema.value ? await queryTasks(core, schema.value, { ids: ids.map((r) => r.id) }) : [];
    state.picker = null;
    state.detailOpen = false;
    state.editor = { viewId: v?.id ?? null, tab, initial: draftOf(v), preview: null, check: null, error: null, key: ++editorKey, ...(returnTo ? { returnTo } : {}) };
    state.screen = 'editor';
  }

  const asView = (d: ViewDraft, base: View | undefined): View => ({
    id: base?.id ?? '(draft)', name: d.name || 'this view', icon: base?.icon ?? null, color: null, filter: d.filter, layout: 'list',
    layout_opts: base?.layout_opts ?? {}, sort: d.sort, group_by: d.group_by,
    hierarchy_mode: d.hierarchy_mode, chip_props: d.chip_props, drop_rules: d.drop_rules, pinned: d.pinned,
    sidebar_group_id: base?.sidebar_group_id ?? null, order_key: base?.order_key ?? '', is_builtin: base?.is_builtin ?? false,
  });

  /** Inferred rules read as the list does: dates as Today or Sun 27 Sep, a parent by its title ([DROP-08]). */
  const friendly = (r: RuleRow): RuleRow => {
    if (r.field === 'parent_id' && r.value) return { ...r, value: schema.value?.filter.tasks?.titleOf(r.value) ?? r.value };
    return /^\d{4}-\d{2}-\d{2}$/.test(r.value) ? { ...r, value: r.value === state.today ? 'Today' : formatDayDate(r.value, state.today) } : r;
  };

  /** [DROP-08] What a new task gets when added here, and whether the rules work for the sample tasks. */
  function ruleCheck(s: Schema, view: View): RuleCheck {
    const blank = blankTaskRow(core);
    const raw = JSON.stringify(view.filter).includes('"sql"');
    const alreadyMatches = !raw && evaluateFilter(view.filter, blank, s.invert);
    const explicit = new Set(view.drop_rules.map((r) => r.field));
    let plan = planViewRules(s, view, blank, false);
    if (!plan.ok) plan = planViewRules(s, { ...view, drop_rules: [] }, blank, false);
    const inferred = raw ? null : alreadyMatches ? [] : plan.ok ? plan.changes.filter((c) => !explicit.has(c.field)).map((c) => friendly(changeRow(s.filter, c))) : null;
    return { inferred, alreadyMatches, problems: alreadyMatches && !view.drop_rules.length ? [] : dropRuleProblems(core, s, view, samples) };
  }

  let previewTimer: ReturnType<typeof setTimeout> | undefined;
  let previewRun = 0;
  function editorChange(d: ViewDraft) {
    const ed = state.editor;
    const s = schema.value;
    if (!ed || !s) return;
    const base = state.views.find((v) => v.id === ed.viewId);
    const view = asView(d, base);
    ed.check = ruleCheck(s, view);
    clearTimeout(previewTimer);
    const run = ++previewRun;
    previewTimer = setTimeout(() => {
      void (async () => {
        try {
          const outline = await displayOutline(core, s, d.filter, d.hierarchy_mode, { sort: d.sort });
          const shown = outline.items.slice(0, 12);
          const rows = new Map((await queryTasks(core, s, { ids: shown.map((i) => i.id) })).map((r) => [r.id, r]));
          const chipProps = d.chip_props.flatMap((k) => s.properties.filter((p) => p.key === k));
          if (run !== previewRun || state.editor !== ed) return;
          ed.preview = {
            count: outline.count,
            rows: shown.map((i) => {
              const r = rows.get(i.id);
              const meta = r ? rowChips(r, { today: state.today, chipProps }).filter((c) => c.kind === 'prop' || c.kind === 'due').map((c) => c.text).join(' · ') : '';
              return { id: i.id, title: String(r?.title ?? '…'), depth: i.depth, context: i.dimmed, meta: i.dimmed ? '' : meta };
            }),
          };
        } catch (e) {
          if (state.editor === ed) ed.preview = null;
          console.warn('preview failed', e);
        }
      })();
    }, 120);
  }

  async function saveView(d: ViewDraft) {
    const ed = state.editor;
    if (!ed) return;
    const base = state.views.find((v) => v.id === ed.viewId);
    const view: ViewInput = {
      name: d.name, filter: d.filter, sort: d.sort, group_by: d.group_by, hierarchy_mode: d.hierarchy_mode, chip_props: d.chip_props,
      drop_rules: d.drop_rules, layout: 'list', layout_opts: base?.layout_opts ?? {}, pinned: d.pinned,
    };
    await runThen('view.save', ed.viewId ? { id: ed.viewId, view } : { view }, {
      field: (problem) => (ed.error = problem),
      after: async () => {
        if (ed.returnTo === 'settings') state.settings.selectedViewId = ed.viewId ?? state.viewId; // a new view is the open one now
        closeScreen();
        if (ed.viewId) await loadOutline();
      },
    });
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

  // ---------------------------------------------------------------- trash and help ([UI-60], [UI-63], ADR 033)

  function leaveList() {
    state.picker = null;
    state.detailOpen = false;
    state.helpPane = null;
    state.editor = null;
    state.entry = null;
    state.editingId = null;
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

  /** [CMD-32] ↑ ↓ in the Trash; the first key selects the first (or last) row. */
  function moveInTrash(delta: number) {
    const ids = state.trash.items.map((i) => i.id);
    if (!ids.length) return;
    const i = state.trash.selected ? ids.indexOf(state.trash.selected) : -1;
    state.trash.selected = ids[i === -1 ? (delta > 0 ? 0 : ids.length - 1) : Math.max(0, Math.min(ids.length - 1, i + delta))] ?? null;
  }

  const trashRows = computed(() => state.trash.items.map((i) => ({ id: i.id, title: i.title, subtasks: i.subtasks, when: formatDeletedAt(i.deletedAt, state.today) })));

  /** The Trash's buttons and menu run the same commands as its keys, on the row they belong to. */
  const trashActions = {
    select: (id: string) => {
      state.trash.selected = id;
    },
    restore: (id: string) => {
      state.trash.selected = id;
      return run('trash.restore');
    },
    purge: (id: string) => {
      state.trash.selected = id;
      return run('trash.purge');
    },
    empty: () => run('trash.empty'),
  };

  // ---------------------------------------------------------------- settings ([UI-22], [PROP-03], [PROP-04])

  const editableProperties = computed<EditableProperty[]>(() =>
    (schema.value?.properties ?? []).map((p) => ({
      id: p.id, key: p.key, name: p.name, type: p.type, show_as_chip: p.show_as_chip, inherited: p.inherited,
      options: p.options.map((x) => ({ id: x.id, label: x.label, ...(x.color ? { color: x.color } : {}) })),
    })),
  );

  async function openSettings(section: SettingsSection = 'general') {
    state.picker = null;
    state.detailOpen = false;
    state.editor = null;
    state.settings.weekStart = await weekStart(core);
    state.settings.section = section;
    state.screen = 'settings';
    if (section === 'properties' && !state.settings.selectedKey && schema.value?.properties[0]) await selectProperty(schema.value.properties[0].key);
    if (section === 'tags') {
      state.settings.tagError = null;
      await loadTags();
    }
  }

  /** [UI-65] Reloads Settings → Tags; the selected tag stays selected while it exists, else the first. */
  async function loadTags() {
    const tags = await tagUsage(core);
    const selected = tags.find((t) => t.tag === state.settings.selectedTag)?.tag ?? tags[0]?.tag ?? null;
    const views = selected ? (await viewsMentioningTag(core, selected)).map((v) => v.name) : [];
    if (selected !== state.settings.selectedTag) state.settings.tagError = null;
    Object.assign(state.settings, { tags, selectedTag: selected, tagViews: views });
  }

  /** [UI-65] Settings → Tags. */
  const tagActions = {
    select: async (tag: string) => {
      state.settings.selectedTag = tag;
      state.settings.tagError = null;
      await loadTags();
    },
    rename: async (from: string, to: string) => {
      await runThen('tag.rename', { from, to }, { field: (problem) => (state.settings.tagError = problem), after: () => (state.settings.selectedTag = normalizeTag(to)) });
      await enqueue(() => loadTags(), 'Show the tags'); // after a failed rename too
    },
    remove: (tag: string) => runThen('tag.delete', { tag }, { after: () => loadTags() }),
    show: (tag: string) => run('tag.show', { tag }),
  };

  async function settingsSection(section: SettingsSection) {
    await openSettings(section);
  }

  async function selectProperty(key: string) {
    const s = schema.value;
    const p = s?.properties.find((x) => x.key === key);
    if (!s || !p) return;
    state.settings.selectedKey = key;
    state.settings.preview = null;
    state.settings.keyError = null;
    const usage = await propertyUsage(core, s, key);
    const values = await o.storage.query<{ value: string }>({
      sql: `SELECT tp.value FROM task_prop tp JOIN task t ON t.id = tp.task_id
            WHERE tp.property_id = ? AND tp.isDeleted IS NOT 1 AND tp.value IS NOT NULL AND t.isDeleted IS NOT 1`,
      params: [p.id],
    });
    const optionCounts: Record<string, number> = {};
    for (const r of values) {
      const v = JSON.parse(r.value) as unknown;
      for (const id of Array.isArray(v) ? v : [v]) if (typeof id === 'string') optionCounts[id] = (optionCounts[id] ?? 0) + 1;
    }
    state.settings.usage = { tasks: usage.tasks, views: usage.views.map((v) => v.name), optionCounts };
  }

  /** Re-reads the selected property after a change (its key may have changed). */
  async function afterPropertyChange(key: string | null) {
    const s = schema.value;
    const next = key && s?.properties.some((p) => p.key === key) ? key : (s?.properties[0]?.key ?? null);
    state.settings.selectedKey = null;
    if (next) await selectProperty(next);
  }

  // ---------------------------------------------------------------- quick filter ([UI-59], ADR 030)

  const quick = {
    /** Reads the typed text; a half-typed filter keeps the last one that parsed. */
    async type(text: string) {
      const q = state.quick;
      const s = schema.value;
      if (!q || !s) return;
      const r = readQuickFilter(text, s.filter);
      const applied = r.kind === 'empty' ? null : r.kind === 'incomplete' ? q.applied : r.filter;
      const note = r.kind === 'title' ? `Titles containing “${r.words}”` : r.kind === 'incomplete' ? 'Not a filter yet' : null;
      const changed = JSON.stringify(applied) !== JSON.stringify(q.applied);
      const why = r.kind === 'incomplete' ? r.error : null;
      state.quick = { ...q, text, applied, note, why };
      // Queued, so a fast ↓ after typing acts on the narrowed list, not the one before it.
      if (changed) {
        await enqueue(() => loadOutline(), 'Show the list');
      }
    },
    close: () => enqueue(async () => { // ADR 053: after the keys before it, before the keys after it
      if (!state.quick) return;
      const had = state.quick.applied !== null;
      state.quick = null;
      if (had) await loadOutline();
    }, 'Show the list'),
    /** A new view: this view's filter and the typed one, with this view's display settings. */
    async save() {
      const v = view.value;
      const q = state.quick;
      if (!v || !q?.applied) return;
      await openViewEditor(null);
      if (!state.editor) return;
      state.editor.initial = { ...draftOf(v), name: `${v.name} · ${q.text.trim()}`, filter: { all: [v.filter, q.applied] }, drop_rules: [], pinned: true };
      state.editor.key = ++editorKey;
    },
  };

  /** [UI-58] Every view for Settings → Views: yours by sidebar group, pinned or not, then the built-in ones. */
  const settingsViews = computed<SettingsViewGroup[]>(() => {
    const s = schema.value;
    if (!s) return [];
    const groupName = (v: View) => state.groups.find((g) => g.id === v.sidebar_group_id)?.name ?? 'Saved views';
    // [UI-58] Where a pinned view sits: its sidebar group, or its ⌘ number for a built-in one.
    const where = (v: View) => (v.is_builtin ? jumpKey(v.id) : `in the “${groupName(v)}” group`);
    const row = (v: View): SettingsView => ({
      id: v.id, name: v.name, summary: filterSummary(v.filter, s.filter, v.group_by), builtin: v.is_builtin, pinned: v.pinned, where: where(v),
    });
    const user = state.views.filter((v) => !v.is_builtin);
    const grouped = state.groups.map((g) => ({ name: g.name, views: user.filter((v) => v.sidebar_group_id === g.id).map(row) }));
    const ungrouped = user.filter((v) => !v.sidebar_group_id || !state.groups.some((g) => g.id === v.sidebar_group_id)).map(row);
    return [
      ...grouped.filter((g) => g.views.length),
      ...(ungrouped.length ? [{ name: 'Saved views', views: ungrouped }] : []),
      { name: 'Built-in', builtin: true, views: state.views.filter((v) => v.is_builtin).map(row) },
    ];
  });

  /** [UI-58] Runs a view command for a view in Settings, as if that view were open. */
  function runOnView(viewId: string, id: string): Promise<void> {
    const v = state.views.find((x) => x.id === viewId);
    if (!v) return Promise.resolve();
    return enqueue(() => runNow(id, undefined, false, [], v), id);
  }

  const viewActions = {
    edit: (id: string) => enqueue(async () => {
      await selectView(id);
      await openViewEditor(id, 'builder', 'settings');
    }, 'view.edit'),
    create: () => openViewEditor(null, 'builder', 'settings'), // "New view" in Settings → Views
    pin: (id: string, pinned: boolean) => runOnView(id, pinned ? 'view.pin' : 'view.unpin'),
    reset: (id: string) => runOnView(id, 'view.reset'),
    restore: () => run('view.restoreBuiltins'), // [VIEW-02]
    remove: (id: string) => runOnView(id, 'view.delete'),
  };

  const settingsActions = {
    create: async () => {
      const keys = new Set(schema.value?.properties.map((p) => p.key));
      let n = 1;
      while (keys.has(`property_${n}`)) n++;
      await runThen('property.create', { key: `property_${n}`, name: `Property ${n}`, type: 'text' }, { after: () => afterPropertyChange(`property_${n}`) });
    },
    update: (key: string, edit: { name?: string; options?: { id?: string; label: string; color?: string }[]; showAsChip?: boolean }) =>
      runThen('property.update', { key, edit }, { after: () => afterPropertyChange(key) }),
    rename: (key: string, newKey: string) =>
      runThen('property.rename', { key, newKey }, { field: (problem) => (state.settings.keyError = problem), after: () => afterPropertyChange(newKey) }),
    previewType: async (key: string, type: string) => {
      const s = schema.value;
      if (!s) return;
      const current = s.properties.find((p) => p.key === key);
      if (!current || current.type === type) {
        state.settings.preview = null;
        return;
      }
      state.settings.preview = { type, ...(await previewTypeChange(core, s, key, type as PropertyDef['type'])) };
    },
    changeType: (key: string, type: string, convert: boolean) => runThen('property.changeType', { key, type, convert }, { after: () => afterPropertyChange(key) }),
    remove: (key: string) => runThen('property.delete', { key }, { after: () => afterPropertyChange(null) }),
    setInherited: async (field: string, inherited: boolean) => {
      await run('settings.setInherited', { field, inherited }); // [PROP-17]
    },
    weekStart: (day: number) => runThen('settings.setWeekStart', { day }, { after: async () => (state.settings.weekStart = await weekStart(core)) }),
    theme: async (theme: ThemePreference) => {
      await o.theme?.set(theme);
      state.settings.theme = theme;
    },
    exportData: () => run('data.export'),
    importData: async (file: File, mode: 'merge' | 'empty') => {
      let data: unknown;
      try {
        data = JSON.parse(await file.text());
      } catch {
        toast('That file isn’t JSON.');
        return;
      }
      await run('data.import', { file: data, mode });
    },
  };

  /** [PROP-17] Which built-in fields are inherited, for Settings → Properties. */
  const builtinInherited = computed(() =>
    Object.fromEntries(['inbox', 'someday', 'do_date', 'due_date', 'deadline'].map((f) => [f, schema.value?.inherited.includes(f) ?? false])),
  );

  /** [UI-60] Help → Keyboard shortcuts. */
  const shortcutGroups = computed(() => shortcutSheet(registry, o.platform));


  // ---------------------------------------------------------------- detail pane

  /** [UI-51] The pane for several selected tasks: shared values, "Mixed" where they differ. */
  const bulk = computed(() => {
    const rows = selectedRows.value;
    const s = schema.value;
    if (state.selection.length < 2 || !s) return null;
    const same = (valueOf: (r: TaskRow) => unknown) => {
      const values = rows.map((r) => JSON.stringify(valueOf(r) ?? null));
      return { mixed: new Set(values).size > 1, value: rows[0] ? valueOf(rows[0]) : null };
    };
    const date = (kind: 'do_date' | 'due_date' | 'deadline', label: string) => {
      const { mixed, value } = same((r) => r[kind]);
      return { kind, label, mixed, text: typeof value === 'string' ? formatDayDate(value, state.today) : null };
    };
    const tags = same((r) => [...((r.tags as string[] | undefined) ?? [])].sort());
    return {
      count: state.selection.length,
      allDone: rows.length > 0 && rows.every((r) => r.status === 'done'),
      fields: [
        date('do_date', 'Do date'), date('due_date', 'Due'), date('deadline', 'Deadline'),
        { kind: 'tags' as const, label: 'Tags', mixed: tags.mixed, text: (tags.value as string[] | null)?.length ? (tags.value as string[]).map((t) => `#${t}`).join(' ') : null },
      ],
      properties: s.properties.map((p) => {
        const { mixed, value } = same((r) => r[p.key]);
        return { key: p.key, name: p.name, type: p.type, value, display: propertyText(p, value), mixed };
      }),
    };
  });

  const detail = computed(() => {
    const t = detailTask.value;
    const s = schema.value;
    if (!t || !s) return null;
    const now = new Date(o.clock.now()).getTime();
    const updated = new Date(String(t.updated_at)).getTime();
    const mins = Math.max(0, Math.round((now - updated) / 60000));
    const ago = mins < 1 ? 'just now' : mins < 60 ? `${mins}m ago` : mins < 1440 ? `${Math.round(mins / 60)}h ago` : `${Math.round(mins / 1440)}d ago`;
    const who = String(t.updated_by ?? '');
    const created = formatDayDate(String(t.created_at).slice(0, 10), state.today).replace(/^\w+ /, '');
    return {
      task: {
        id: t.id, title: String(t.title), notes: (t.notes as string | null) ?? null, status: String(t.status), do_date: (t.do_date as string | null) ?? null,
        due_date: (t.due_date as string | null) ?? null, deadline: (t.deadline as string | null) ?? null, tags: (t.tags as string[]) ?? [],
        footer: `Created ${created} · updated by ${who === 'hermes' ? 'Hermes' : who} ${ago}`,
        // [UI-44] where inherited values come from
        inherited: Object.fromEntries((['do_date', 'due_date', 'deadline'] as const).flatMap((f) => {
          const from = t[`${f}__from`] as string | null | undefined;
          return from && from !== t.id ? [[f, s.filter.tasks?.titleOf(from) ?? 'a parent task']] : [];
        })),
        flags: Object.fromEntries((['inbox', 'someday'] as const).map((f) => {
          const own = t[`${f}__own`] as number | null | undefined;
          const from = t[`${f}__from`] as string | null | undefined;
          return [f, { own: own == null ? null : own === 1, effective: t[f] === 1, from: from && from !== t.id ? (s.filter.tasks?.titleOf(from) ?? 'a parent task') : undefined }];
        })) as Record<'inbox' | 'someday', { own: boolean | null; effective: boolean; from?: string }>,
      },
      breadcrumb: [...(t.ancestor_ids ?? [])].reverse().map((id) => s.filter.tasks?.titleOf(id) ?? ''),
      properties: s.properties.map((p) => ({ key: p.key, name: p.name, type: p.type, value: t[p.key], display: propertyText(p, t[p.key]) })),
    };
  });

  await refresh();
  return {
    state, schema, view, listRows, rowData, sidebar, header, detail, registry, undo, context, run, runKey, refresh, loadRows, select,
    selectView, saveRowEdit, pickerProps, contextMenu, onRowContext, viewMenu, onViewContext, settingsViews, viewActions, tagActions, quick, countText, bulk, entry, entryRow, quickEntry, onPick, pickField, isEditing, toast, platform: o.platform,
    justShifted, answerAsk, viewNotice, openViewEditor, editorChange, openFromSidebar, editorLeave, saveView, closeScreen, openSettings, openTrash, openHelp, trashRows, trashActions, settingsSection, selectProperty, settingsActions,
    editableProperties, builtinInherited, shortcutGroups, keyOf, lingerMs, startDrag, dragOver, endDrag, cancelDrag, dragView,
  };
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;
export { CoreError };
