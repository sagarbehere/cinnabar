// App state: wires core, storage and the UI. Components render it; every change goes through
// a command ([CMD-02]).
import {
  builtinViewId, CoreError, createContext, createDefaultRegistry, displayOutline, ensureBuiltinViews, formatKeys, loadSchema,
  loadViews, moveToTargets, queryTasks, repairCycles, UndoStack, withTasksView,
  type Clock, type CommandContext, type CommandEvent, type LocalState, type OutlineItem, type Schema, type UiActions, type View,
} from '@cmtodo/core';
import { compileFilter, formatFilter, parseFilter, type TaskRow } from '@cmtodo/filter';
import type { StorageAdapter } from '@cmtodo/storage';
import {
  buildRows, dropToastText, filterSummary, formatDayDate, parseDateInput, propertyText, rowChips,
  type IconName, type ListRow, type PickerItem, type RowData,
} from '@cmtodo/ui';
import { computed, reactive, shallowRef } from 'vue';

export type PickerKind =
  | 'palette' | 'shortcuts' | 'do_date' | 'due_date' | 'deadline' | 'tags' | 'move' | 'property' | 'property-value'
  | 'new-task' | 'new-subtask' | 'filter';

export interface AppOptions {
  storage: StorageAdapter;
  localState: LocalState;
  clock: Clock;
  device: string;
  platform: 'mac' | 'other';
}

const BUILTIN_STYLE: Record<string, { icon: IconName; tone: string; filled?: boolean; counted: boolean }> = {
  inbox: { icon: 'inbox', tone: 'acc', counted: true },
  today: { icon: 'star', tone: 'star', filled: true, counted: true },
  upcoming: { icon: 'calendar', tone: 'red', counted: false },
  this_week: { icon: 'week', tone: 'ok', counted: true },
  anytime: { icon: 'layers', tone: 'anytime', counted: false },
  someday: { icon: 'archive', tone: 'someday', counted: false },
  logbook: { icon: 'check', tone: 'logbook', counted: false },
};

export async function createAppStore(o: AppOptions) {
  const core = createContext({ storage: o.storage, device: o.device, clock: o.clock });
  const registry = createDefaultRegistry();
  const undo = new UndoStack();
  await ensureBuiltinViews(core);
  await repairCycles(core);
  const builtinKeyOf = new Map(Object.keys(BUILTIN_STYLE).map((k) => [builtinViewId(core, k), k]));

  const schema = shallowRef<Schema | null>(null);
  const state = reactive({
    views: [] as View[],
    counts: {} as Record<string, number>,
    viewId: '',
    outline: [] as OutlineItem[],
    count: 0,
    rows: new Map<string, TaskRow>(),
    selection: [] as string[],
    anchor: null as string | null,
    activeId: null as string | null,
    editingId: null as string | null,
    detailOpen: false,
    picker: null as { kind: PickerKind; key?: string } | null,
    pickerTasks: [] as { id: string; title: string }[],
    pickerViews: [] as View[],
    tags: [] as string[],
    toast: null as { message: string; action?: string } | null,
    collapsed: new Set<string>((await o.localState.get<string[]>('collapsed')) ?? []),
    expandedCompleted: new Set<string>((await o.localState.get<string[]>('expandedCompleted')) ?? []),
    lingering: new Set<string>(),
    today: o.clock.today(),
  });

  const view = computed(() => state.views.find((v) => v.id === state.viewId));
  const builtinKey = (id: string) => builtinKeyOf.get(id);

  // ---------------------------------------------------------------- loading

  async function loadCounts(views: View[], s: Schema) {
    const counted = views.filter((v) => !v.is_builtin || BUILTIN_STYLE[builtinKey(v.id) ?? '']?.counted);
    if (!counted.length) return {};
    const parts = counted.map((v) => compileFilter(v.filter, s.compile));
    const [row] = await o.storage.query({
      sql: `${withTasksView(core, s)} SELECT ${parts.map((p, i) => `coalesce(sum(${p.sql}), 0) AS c${i}`).join(', ')} FROM tasks_v`,
      params: parts.flatMap((p) => p.params),
    });
    return Object.fromEntries(counted.map((v, i) => [v.id, Number(row?.[`c${i}`] ?? 0)]));
  }

  async function loadOutline() {
    const s = schema.value;
    const v = view.value;
    if (!s || !v) return;
    const groupField = v.group_by?.by === 'field' && ['do_date', 'due_date', 'deadline'].includes(v.group_by.field)
      ? (v.group_by.field as 'do_date' | 'due_date' | 'deadline')
      : undefined;
    const outline = await displayOutline(core, s, v.filter, v.group_by?.by === 'field' ? 'flat' : v.hierarchy_mode, {
      completedChildren: (v.layout_opts.completed_children as 'collapsed' | 'hidden' | undefined) ?? 'collapsed',
      expanded: state.expandedCompleted,
      lingering: state.lingering,
      ...(groupField ? { groupField } : {}),
    });
    state.outline = outline.items;
    state.count = outline.count;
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
        if (!state.views.some((v) => v.id === state.viewId)) {
          const last = await o.localState.get<string>('lastView');
          state.viewId = state.views.find((v) => v.id === last)?.id ?? builtinViewId(core, 'today');
        }
        state.counts = await loadCounts(state.views, schema.value);
        await loadOutline();
        // Reload cached rows (they may have changed) plus headings and the detail task.
        const inView = new Set(state.outline.map((i) => i.id));
        for (const id of [...state.rows.keys()]) if (!inView.has(id) && !state.selection.includes(id)) state.rows.delete(id);
        const headings = state.outline.filter((i) => i.depth === 0 && i.dimmed).map((i) => i.id);
        await loadRows([...new Set([...state.rows.keys(), ...headings, ...state.selection])], true);
        state.selection = state.selection.filter((id) => state.rows.has(id));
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
  const changeSignal = {
    sql: `SELECT (SELECT max(updatedAt) FROM task) a, (SELECT count(*) FROM task) b, (SELECT max(updatedAt) FROM task_tag) c,
      (SELECT max(updatedAt) FROM task_prop) d, (SELECT max(updatedAt) FROM view) e, (SELECT max(updatedAt) FROM property_def) f`,
    params: [],
  };
  let lastSignal = '';
  o.storage.subscribe(changeSignal, (rows) => {
    const sig = JSON.stringify(rows);
    if (sig === lastSignal) return;
    lastSignal = sig;
    void refresh();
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
      out.set(id, { title: String(r.title), status: String(r.status), chips: rowChips(r, { today: state.today, chipProps: chipProps.value }) });
    }
    return out;
  });

  const navigable = computed(() =>
    listRows.value.flatMap((r) => (r.kind === 'task' ? [r.id] : r.kind === 'completed-toggle' ? [`c:${r.parentId}`] : [])),
  );

  const sidebar = computed(() => {
    const builtin = state.views.filter((v) => v.is_builtin).map((v) => {
      const style = BUILTIN_STYLE[builtinKey(v.id) ?? ''];
      return { id: v.id, name: v.name, icon: style?.icon ?? 'filter', tone: style?.tone, filled: style?.filled, count: style?.counted ? state.counts[v.id] : undefined };
    });
    const user = state.views.filter((v) => !v.is_builtin).map((v) => ({ id: v.id, name: v.name, icon: 'filter' as IconName, count: state.counts[v.id] }));
    return { builtin, groups: user.length ? [{ id: 'saved', name: 'Saved views', views: user }] : [] };
  });

  const header = computed(() => {
    const v = view.value;
    const s = schema.value;
    if (!v || !s) return null;
    const style = v.is_builtin ? BUILTIN_STYLE[builtinKey(v.id) ?? ''] : undefined;
    const [y, m, d] = state.today.split('-').map(Number) as [number, number, number];
    const date = new Date(y, m - 1, d);
    const subtitle = `${date.toLocaleDateString('en-GB', { weekday: 'long' })}, ${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })}`;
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
  function notify(e: CommandEvent) {
    if (e.type === 'created') createdId = e.id;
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
  }

  const isEditing = () => state.editingId !== null || isTextFocused();
  const isTextFocused = () => {
    const el = document.activeElement;
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
  };

  const ui: UiActions = {
    openPalette: () => openPicker('palette'),
    moveSelection: (delta, extend) => moveSelection(delta, extend),
    openDetail: () => {
      state.detailOpen = true;
    },
    closeDetail: () => {
      if (state.picker) state.picker = null;
      else if (state.editingId) state.editingId = null;
      else state.detailOpen = false;
    },
    setExpanded: (expanded) => setExpanded(expanded),
    startRename: () => {
      state.editingId = state.selection[0] ?? null;
    },
    // P (priority) arrives with a fixed property: go straight to its values.
    openPicker: (kind, key) => (kind === 'property' && key ? openPicker('property-value', key) : openPicker(kind)),
    editFilter: () => openPicker('filter'),
    jumpToPinnedView: async (n) => {
      const v = state.views.filter((x) => x.pinned)[n - 1];
      if (v) await selectView(v.id);
    },
    showShortcuts: () => openPicker('shortcuts'),
    promptNewTask: (kind) => openPicker(kind === 'task' ? 'new-task' : 'new-subtask'),
    // Filled in by the view editor and settings screens (next commits).
    openViewEditor: () => toast('The view editor is being built.'),
    openSettings: () => toast('Settings are being built.'),
    pickSidebarGroup: () => toast('Pinning is being built.'),
  };

  const context = (): CommandContext => ({
    core,
    undo,
    selection: [...state.selection],
    ...(view.value ? { view: view.value } : {}),
    editing: isEditing(),
    ui,
    schema: async () => schema.value ?? loadSchema(core),
    notify,
  });

  // UI state is persisted without waiting: it never blocks a command (and Evolu doesn't always
  // report completion for local-only tables).
  // Commands run one after another, so a fast typist's keys apply in order (e.g. switching view,
  // then moving the selection in the new view).
  let queue: Promise<void> = Promise.resolve();
  function run(id: string, args?: unknown): Promise<void> {
    queue = queue.then(() => runNow(id, args));
    return queue;
  }

  /**
   * Queues a key press. It is resolved to a command when its turn comes, against the state the
   * earlier keys left behind (a queued ↓ changes what Enter means).
   */
  function runKey(keys: string): Promise<void> {
    queue = queue.then(() => {
      // A key pressed while a picker was opening belongs to the picker, not the list.
      if (state.picker || state.editingId) return;
      const command = registry.commandForKeys(keys, context());
      return command ? runNow(command.id) : undefined;
    });
    return queue;
  }

  async function runNow(id: string, args?: unknown) {
    const completing = id === 'task.toggleComplete' ? state.selection.filter((s) => state.rows.get(s)?.status === 'open') : [];
    try {
      const before = undo.nextUndo;
      await registry.run(id, context(), args);
      completing.forEach((c) => state.lingering.add(c)); // [UI-17]
      // Refresh right away after data changes (the live query would catch them too, a moment later).
      const changedData = id === 'edit.undo' || id === 'edit.redo' || undo.nextUndo !== before || createdId !== null;
      if (changedData) await refresh();
      if (createdId) {
        const created = createdId;
        createdId = null;
        await loadRows([created]);
        select(created, 'replace');
      }
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e));
    }
  }

  // ---------------------------------------------------------------- selection and view

  function select(id: string, mode: 'replace' | 'extend' | 'toggle') {
    state.activeId = id;
    if (id.startsWith('c:')) {
      state.selection = [];
      return;
    }
    if (mode === 'toggle') state.selection = state.selection.includes(id) ? state.selection.filter((x) => x !== id) : [...state.selection, id];
    else if (mode === 'extend' && state.anchor) {
      const ids = navigable.value.filter((x) => !x.startsWith('c:'));
      const [a, b] = [ids.indexOf(state.anchor), ids.indexOf(id)].sort((x, y) => x - y) as [number, number];
      state.selection = a >= 0 ? ids.slice(a, b + 1) : [id];
    } else {
      state.selection = [id];
      state.anchor = id;
    }
  }

  function moveSelection(delta: number, extend: boolean) {
    const ids = navigable.value;
    if (!ids.length) return;
    const i = state.activeId ? ids.indexOf(state.activeId) : -1;
    const next = ids[Math.max(0, Math.min(ids.length - 1, i === -1 ? (delta > 0 ? 0 : ids.length - 1) : i + delta))] as string;
    select(next, extend ? 'extend' : 'replace');
  }

  async function setExpanded(expanded: boolean) {
    const id = state.activeId;
    if (!id) return;
    if (id.startsWith('c:')) {
      const parent = id.slice(2);
      if (expanded) state.expandedCompleted.add(parent);
      else state.expandedCompleted.delete(parent);
      void o.localState.set('expandedCompleted', [...state.expandedCompleted]); // [UI-15]
      await loadOutline();
      return;
    }
    if (expanded) state.collapsed.delete(id);
    else state.collapsed.add(id);
    void o.localState.set('collapsed', [...state.collapsed]);
  }

  async function toggleCompleted(parentId: string) {
    state.activeId = `c:${parentId}`;
    await setExpanded(!state.expandedCompleted.has(parentId));
  }

  async function selectView(id: string) {
    state.viewId = id;
    state.selection = [];
    state.activeId = null;
    state.anchor = null;
    state.lingering = new Set(); // [UI-17] leaving the view drops struck-through tasks
    void o.localState.set('lastView', id);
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
    } else if (kind === 'tags') {
      state.tags = (await o.storage.query<{ tag: string }>({ sql: 'SELECT DISTINCT tag FROM task_tag WHERE isDeleted IS NOT 1 ORDER BY tag', params: [] })).map((r) => r.tag);
    }
    state.picker = key ? { kind, key } : { kind };
  }

  /** Opens the picker for a detail-pane field (opening a picker changes nothing by itself). */
  async function pickField(kind: 'do_date' | 'due_date' | 'deadline' | 'tags' | 'property', key?: string) {
    if (kind === 'property' && key) await openPicker('property-value', key);
    else if (kind !== 'property') await openPicker(kind);
  }

  const detailTask = computed(() => (state.selection.length === 1 ? state.rows.get(state.selection[0] as string) : undefined));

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
    const dateExtra = (q: string): PickerItem[] => {
      if (!q.trim()) return [];
      const d = parseDateInput(q, state.today);
      return d ? [{ value: d, label: formatDayDate(d, state.today), hint: q }] : [];
    };
    switch (p.kind) {
      case 'palette':
        return {
          title: 'Command palette', placeholder: 'Find tasks, views and commands',
          items: [
            ...registry.available(context()).filter((c) => c.id !== 'palette.open').map((c) => ({
              value: `cmd:${c.id}`, label: c.title, group: 'Commands', ...(c.keys?.[0] ? { hint: formatKeys(c.keys[0].keys, o.platform) } : {}),
            })),
            ...state.views.map((v) => ({ value: `view:${v.id}`, label: v.name, group: 'Views' })),
            ...state.pickerTasks.map((t) => ({ value: `task:${t.id}`, label: t.title, group: 'Tasks' })),
          ],
        };
      case 'shortcuts':
        return {
          title: 'Keyboard shortcuts', placeholder: 'Search shortcuts',
          items: registry.all().filter((c) => c.keys?.length).map((c) => ({ value: `cmd:${c.id}`, label: c.title, hint: c.keys!.map((k) => formatKeys(k.keys, o.platform)).join(' · ') })),
        };
      case 'do_date':
      case 'due_date':
      case 'deadline':
        return { title: { do_date: 'When', due_date: 'Due date', deadline: 'Deadline' }[p.kind], placeholder: 'tmrw, next fri, oct 5…', items: dateItems(), extra: dateExtra };
      case 'tags': {
        const current = new Set((task?.tags as string[] | undefined) ?? []);
        return {
          title: 'Tags', placeholder: 'Add or remove tags', multi: true,
          items: [...new Set([...state.tags, ...current])].map((t) => ({ value: `tag:${t}`, label: `#${t}`, checked: current.has(t) })),
          extra: (q: string) => {
            const t = q.trim().replace(/^#/, '').toLowerCase();
            return t && !state.tags.includes(t) && !current.has(t) ? [{ value: `tag:${t}`, label: `Create #${t}` }] : [];
          },
        };
      }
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
          const selected = new Set(Array.isArray(value) ? value : value ? [value] : []);
          return {
            title: prop.name, placeholder: prop.name, multi: prop.type === 'multi_select',
            items: [...prop.options.map((x) => ({ value: `opt:${x.id}`, label: x.label, checked: selected.has(x.id) })), { value: 'clear', label: 'Clear' }],
          };
        }
        if (prop.type === 'date') return { title: prop.name, placeholder: 'tmrw, next fri, oct 5…', items: dateItems(), extra: dateExtra };
        return {
          title: prop.name, placeholder: prop.type === 'duration' ? '15m, 1h 30m…' : prop.name, items: [{ value: 'clear', label: 'Clear' }],
          extra: (q: string) => (q.trim() ? [{ value: `set:${q.trim()}`, label: `Set to “${q.trim()}”` }] : []),
        };
      }
      case 'new-task':
      case 'new-subtask':
        return {
          title: p.kind === 'new-task' ? 'New task' : 'New subtask', placeholder: p.kind === 'new-task' ? 'New task title' : 'New subtask title', items: [],
          extra: (q: string) => (q.trim() ? [{ value: `create:${q.trim()}`, label: `Create “${q.trim()}”`, hint: '↵' }] : []),
        };
      case 'filter': {
        return {
          title: 'Edit filter', placeholder: 'e.g. open & do <= today', items: [], initialQuery: view.value ? formatFilter(view.value.filter, s.filter) : '',
          extra: (q: string) => {
            const r = parseFilter(q, s.filter);
            return r.ok ? [{ value: `apply:${q}`, label: `Apply: ${formatFilter(r.filter, s.filter) || 'all tasks'}`, hint: '↵' }] : [{ value: '', label: r.error.message }];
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
      case 'palette':
      case 'shortcuts':
        state.picker = null;
        if (kind === 'cmd') await run(arg);
        else if (kind === 'view') await selectView(arg);
        else if (kind === 'task') {
          await loadRows([arg]);
          select(arg, 'replace');
          state.detailOpen = true;
        }
        return;
      case 'do_date':
      case 'due_date':
      case 'deadline':
        state.picker = null;
        await run({ do_date: 'task.setDoDate', due_date: 'task.setDueDate', deadline: 'task.setDeadline' }[p.kind], { date: value === 'clear' ? null : value });
        return;
      case 'tags': {
        const task = detailTask.value;
        const current = new Set((task?.tags as string[] | undefined) ?? []);
        if (current.has(arg)) current.delete(arg);
        else current.add(arg);
        await run('task.setTags', { tags: [...current] });
        return;
      }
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
          const current = new Set((detailTask.value?.[prop.key] as string[] | null | undefined) ?? []);
          if (current.has(arg)) current.delete(arg);
          else current.add(arg);
          next = [...current];
        } else if (kind === 'opt') next = arg;
        else if (prop.type === 'duration') {
          const m = /^(?:(\d+)\s*h)?\s*(?:(\d+)\s*m?)?$/.exec(arg.trim());
          next = m && (m[1] || m[2]) ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : null;
        } else if (prop.type === 'number') next = Number(arg);
        else if (prop.type === 'date') next = value;
        else next = arg;
        if (prop.type !== 'multi_select') state.picker = null;
        await run(prop.key === 'priority' ? 'task.setPriority' : 'task.setProperty', { key: prop.key, value: next });
        return;
      }
      case 'new-task':
      case 'new-subtask':
        state.picker = null;
        if (kind === 'create') await run(p.kind === 'new-task' ? 'task.new' : 'task.newSubtask', { title: arg });
        return;
      case 'filter': {
        const r = parseFilter(arg, s.filter);
        if (!r.ok) return;
        state.picker = null;
        await run('view.setFilter', { filter: r.filter });
        return;
      }
    }
  }

  // ---------------------------------------------------------------- detail pane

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
      },
      breadcrumb: [...(t.ancestor_ids ?? [])].reverse().map((id) => s.filter.tasks?.titleOf(id) ?? ''),
      properties: s.properties.map((p) => ({ key: p.key, name: p.name, type: p.type, value: t[p.key], display: propertyText(p, t[p.key]) })),
    };
  });

  await refresh();
  return {
    state, schema, view, listRows, rowData, sidebar, header, detail, registry, undo, context, run, runKey, refresh, loadRows, select,
    selectView, toggleCompleted, pickerProps, onPick, pickField, isEditing, toast, platform: o.platform,
  };
}

export type AppStore = Awaited<ReturnType<typeof createAppStore>>;
export { CoreError };
