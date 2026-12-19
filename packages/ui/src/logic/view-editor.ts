// The view editor's editing state (ADR 099, R-11 d): the draft, the Builder's model, the Text tab's
// text and the rule rows, made once per opening. The component binds to it and the store reads it,
// so nothing keeps a copy: whether there are changes ([UI-67]) and the draft as it would be saved
// are worked out here.
import {
  asChanged,
  groupingOf,
  NEW_VIEW,
  sameJson,
  belowChoice,
  countChoice,
  storedBelow,
  storedCount,
  type BelowChoice,
  type CountChoice,
  type ViewCount,
  ruleActions,
  ruleFields,
  sortingOf,
  sortsSubtasks as sortSortsSubtasks,
  timesFirst,
  type Changed,
  type ChipsMode,
  type SortField,
  type DropAction,
  type DropRule,
  type GroupBy,
  type GroupOrder,
  type View,
  type ViewInput,
  type ViewPatch,
  type ViewRuleCheck,
  type ViewSort,
  countTotal,
  savesRules,
  viewAsStored,
  viewShapeProblem,
} from '@cinnabar/core';
import { formatFilter, parseFilter, type Filter, type Op, type SchemaContext } from '@cinnabar/filter';
import { computed, reactive } from 'vue';
import {
  fromBuilder,
  newCondition,
  toBuilder,
  type BuilderCondition,
  type BuilderGroup,
  type BuilderModel,
} from './builder';
import { filterTextProblem, groupingOfOption, ruleFromRow, ruleRow, type RuleRow } from './editor';

/** [UI-21] How many of the matching tasks the live preview lists (it counts them all). */
const PREVIEW_ROWS = 12;
/** [UI-21] ADR 212 point 14: in a grouped view, how many of each group's rows it lists. */
const PREVIEW_PER_GROUP = 3;

/**
 * [UI-21] ADR 212's amendment, point 8: what the live preview draws of the list's rows (`buildRows`, as the list lays them
 * out), so the headings and their order are the list's: ungrouped, the first `PREVIEW_ROWS` tasks; grouped, every heading
 * that has a row, each with its first `PREVIEW_PER_GROUP` (point 14, B-178: the first 12 could show one group only).
 */
export function previewRows<R extends { kind: string }>(rows: readonly R[]): R[] {
  const grouped = rows.some((r) => r.kind === 'group');
  const out: R[] = [];
  let tasks = 0;
  let headings: R[] = []; // drawn above the next task shown: the rest's heading and a group's can come together ([VIEW-20])
  for (const r of rows) {
    if (!grouped && tasks === PREVIEW_ROWS) break;
    if (r.kind !== 'task') {
      // a heading: a group's, the "At a set time" section's or the rest's below it
      if (r.kind === 'group') headings = headings.filter((h) => h.kind !== 'group'); // a group with no task shown isn't drawn
      headings.push(r);
      if (grouped) tasks = 0;
      continue;
    }
    if (grouped && tasks === PREVIEW_PER_GROUP) continue;
    out.push(...headings, r);
    headings = [];
    tasks++;
  }
  return out;
}

export interface ViewDraft {
  name: string;
  /** [VIEW-01] ADR 228: the icon's name as stored (one this build doesn't draw is kept); none: the filter icon. */
  icon: string | null;
  filter: Filter;
  sort: ViewSort;
  group_by: GroupBy;
  hierarchy_mode: 'context' | 'flat';
  /** [PROP-14] The default chips, or `chip_props` chosen for this view (ADR 100). */
  chips: ChipsMode;
  chip_props: string[];
  drop_rules: DropRule[];
  pinned: boolean;
  /** [VIEW-21] The view's display options as stored (its choice of a sidebar count, `count`). */
  layout_opts: Record<string, unknown>;
}
export type EditorTab = 'builder' | 'text';

/** [UI-21] The editor's draft for a view, or a new view's (core's `NEW_VIEW`, R-68). */
export function draftOf(v: View | undefined, ctx: SchemaContext): ViewDraft {
  if (!v) {
    const n = NEW_VIEW;
    return {
      name: '',
      icon: null,
      filter: structuredClone(n.filter),
      sort: structuredClone(n.sort),
      group_by: n.group_by,
      hierarchy_mode: n.hierarchy_mode,
      drop_rules: [...n.drop_rules],
      pinned: n.pinned,
      chips: n.chips,
      chip_props: [...n.chip_props],
      layout_opts: { ...n.layout_opts },
    };
  }
  return {
    name: v.name,
    icon: v.icon,
    filter: v.filter,
    sort: sortingOf(v),
    group_by: groupingOf(v, ctx),
    hierarchy_mode: v.hierarchy_mode,
    chips: v.chips,
    chip_props: [...v.chip_props],
    drop_rules: v.drop_rules as DropRule[],
    pinned: v.pinned,
    layout_opts: { ...v.layout_opts },
  };
}

/** [UI-21] What Save of a new view sends: the draft's fields; core's write fills what they leave out (R-68, R-334). */
export const toViewInput = (draft: ViewDraft): ViewInput => ({
  name: draft.name,
  icon: draft.icon,
  filter: draft.filter,
  sort: draft.sort,
  group_by: draft.group_by,
  hierarchy_mode: draft.hierarchy_mode,
  chips: draft.chips,
  chip_props: draft.chip_props,
  drop_rules: draft.drop_rules,
  pinned: draft.pinned,
  layout_opts: draft.layout_opts,
});

/**
 * [UI-21] [UI-67] What Save of an existing view sends: the fields the draft changed since the editor
 * opened, and only those (ADR 126), so another device's change to another field survives the save; on
 * the same field, the later save wins. Compared by value. What saving repairs, core's `updateView` adds from the
 * view as stored when it writes (Q74). The one maker of a view's `Changed` patch (ADR 138 decisions 2 and 5).
 */
export function changedFields(opened: ViewDraft, draft: ViewDraft): Changed<ViewPatch> {
  return asChanged(draftChanges(opened, draft) as ViewPatch);
}

/** [UI-67] The fields the person changed since the editor opened, compared by value: Save's patch and the "Discard?" question alike (R-129). */
function draftChanges(opened: ViewDraft, draft: ViewDraft): Partial<ViewDraft> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(draft) as (keyof ViewDraft)[])
    if (!sameJson(draft[key], opened[key])) out[key] = draft[key];
  return out as Partial<ViewDraft>;
}

/** [DROP-08] [UI-21] The draft as the view Save would store, for the rule checks: core's `viewAsStored` (R-334); unnamed yet, "this view". */
export const draftAsView = (draft: ViewDraft, base: View | undefined): View => ({
  ...viewAsStored(toViewInput(draft), base),
  name: draft.name || 'this view',
});

/** [UI-21] A line of the live preview: a group's heading (ADR 212's amendment, point 8), or a task. */
export type PreviewRow =
  | { kind: 'heading'; key: string; title: string }
  | {
      kind: 'task';
      key: string;
      id: string;
      title: string;
      depth: number;
      /** A context ancestor, shown dimmed, not a match ([UI-43]). */
      context: boolean;
      meta: string;
    };
/** [UI-21] How many matching tasks the preview counts but doesn't list (a dimmed context row isn't a match, [UI-43]). */
export const previewMore = (preview: { count: ViewCount; rows: readonly PreviewRow[] }): number =>
  Math.max(0, countTotal(preview.count) - preview.rows.filter((r) => r.kind === 'task' && !r.context).length);

/** [DROP-08] The drop rules' check (core's `viewRuleCheck`), its inferred changes as the editor shows them. */
export type RuleCheck = Omit<ViewRuleCheck, 'inferred'> & { inferred: readonly RuleRow[] | null };

/** Drafts are plain JSON; copying through JSON also unwraps reactive proxies. */
// arch-exception(json-read-by-hand): a copy of a draft through its own JSON, which reads back whole: nothing outside is read
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

type Ctx = () => SchemaContext;
type EditorState = ReturnType<typeof openState>;

function openState(initial: ViewDraft, ctx: Ctx, tab: EditorTab) {
  const { drop_rules, ...rest } = copy(initial);
  const s = reactive({
    tab,
    /** Everything but the rules, which are `rules` as typed (a second copy of them here went stale). */
    draft: rest as Omit<ViewDraft, 'drop_rules'>,
    builder: toBuilder(initial.filter, ctx()) as BuilderModel,
    builderError: null as { error: string; path: number[] } | null,
    text: formatFilter(initial.filter, ctx()),
    textError: null as string | null,
    rules: drop_rules.map((r) => ruleRow(ctx(), r)),
  });
  s.textError = filterTextProblem(s.text, ctx()); // a view that needs repair says why at once (ADR 098)
  return s;
}

/** [UI-20] The two tabs and the Builder's rows; another tab starts from the last valid filter. */
function filterEdits(s: EditorState, ctx: Ctx) {
  const onBuilderChange = () => {
    const r = fromBuilder(s.builder, ctx());
    s.builderError = r.ok ? null : { error: r.error, path: r.path };
    if (r.ok) s.draft.filter = r.filter;
  };
  const edit =
    <A extends unknown[]>(change: (...args: A) => void) =>
    (...args: A) => {
      change(...args);
      onBuilderChange();
    };
  return {
    selectTab(next: EditorTab) {
      if (next === 'builder') {
        s.builder = toBuilder(s.draft.filter, ctx());
        s.builderError = null;
      } else {
        s.text = formatFilter(s.draft.filter, ctx());
        s.textError = filterTextProblem(s.text, ctx()); // none, unless the stored filter needs repair (ADR 098)
      }
      s.tab = next;
    },
    setText(value: string) {
      s.text = value;
      const r = parseFilter(value, ctx());
      s.textError = r.ok ? null : r.error.message;
      if (r.ok) s.draft.filter = r.filter;
    },
    setMode: edit((group: BuilderGroup | null, mode: 'all' | 'any') => void ((group ?? s.builder).mode = mode)),
    setField: edit((c: BuilderCondition, field: string) => void Object.assign(c, newCondition(ctx(), field))),
    setOp: edit((c: BuilderCondition, op: Op) => void (c.op = op)),
    setValue: edit((c: BuilderCondition, value: string) => void (c.value = value)),
    addCondition: edit(
      (group?: BuilderGroup) => void (group ? group.items : s.builder.items).push(newCondition(ctx())),
    ),
    addGroup: edit(
      () => void s.builder.items.push({ kind: 'group', mode: 'any', items: [newCondition(ctx(), 'tags')] }),
    ),
    removeItem: edit((i: number, group?: BuilderGroup) => void (group ? group.items : s.builder.items).splice(i, 1)),
  };
}

/** [UI-21] Name, layout, sort and chips; `countByDefault`: what the sidebar counts for this view with no choice of its own ([VIEW-21], ADR 248). */
function displayEdits(s: EditorState, ctx: Ctx, countByDefault: CountChoice) {
  const sortFields = (): SortField[] => (s.draft.sort.kind === 'fields' ? s.draft.sort.fields : []);
  /** [VIEW-11] "Sort subtasks too" (on unless turned off), kept across edits to the sort fields. */
  const sortsSubtasks = () => sortSortsSubtasks(s.draft.sort);
  const setSorts = (fields: SortField[]) =>
    void (s.draft.sort = { kind: 'fields', fields, ...(sortsSubtasks() ? {} : { subtasks: false as const }) });
  return {
    sortFields: computed(sortFields),
    sortsSubtasks: computed(sortsSubtasks),
    /** [VIEW-20] A view sorted by hand: its tasks at a set time today first, in this direction, or not (ADR 203). */
    timesFirst: computed(() => timesFirst(s.draft.sort)),
    setName: (name: string) => void (s.draft.name = name),
    setIcon: (icon: string) => void (s.draft.icon = icon), // [UI-21] ADR 228
    setPinned: (pinned: boolean) => void (s.draft.pinned = pinned),
    setHierarchy: (mode: 'context' | 'flat') => void (s.draft.hierarchy_mode = mode),
    /** [VIEW-21] ADR 248: *Count in sidebar*: the view's choice, else its default (core's `countChoice`). */
    countChoice: computed(() => countChoice(s.draft.layout_opts, countByDefault)),
    /** [VIEW-21] ADR 248 decision 8: written in the one form core reads back (`storedCount`). */
    setCountChoice: (c: CountChoice) => void (s.draft.layout_opts = { ...s.draft.layout_opts, count: storedCount(c) }),
    /** [VIEW-22] ADR 262: *Parent shows*: the view's choice, else the open count (core's `belowChoice`). */
    belowChoice: computed(() => belowChoice(s.draft.layout_opts)),
    /** [VIEW-22] Written in the one form core reads back (`storedBelow`), the view's other display choices kept. */
    setBelowChoice: (c: BelowChoice) => void (s.draft.layout_opts = { ...s.draft.layout_opts, below: storedBelow(c) }),
    setGroup: (option: string) => void (s.draft.group_by = groupingOfOption(option, ctx())), // a new field: its order's defaults
    /** [VIEW-18] ADR 212's amendment, point 10: the groups' direction, or where "No value" goes (`GroupOrder`). */
    setGroupOrder(order: GroupOrder) {
      const g = s.draft.group_by;
      if (g?.by === 'field') s.draft.group_by = { ...g, ...order };
    },
    addSort(fields: readonly { name: string }[]) {
      const used = new Set(sortFields().map((f) => f.field));
      const next = fields.find((f) => !used.has(f.name));
      if (next) setSorts([...sortFields(), { field: next.name, dir: 'asc' }]);
    },
    setSort: (i: number, patch: Partial<SortField>) =>
      setSorts(sortFields().map((f, j) => (j === i ? { ...f, ...patch } : f))),
    removeSort(i: number) {
      const fields = sortFields().filter((_, j) => j !== i);
      if (fields.length) setSorts(fields);
      else s.draft.sort = { kind: 'manual' };
    },
    setTimesFirst: (dir: SortField['dir'] | undefined) =>
      void (s.draft.sort = dir ? { kind: 'manual', times: dir } : { kind: 'manual' }),
    setSortsSubtasks: (on: boolean) =>
      void (s.draft.sort = { kind: 'fields', fields: sortFields(), ...(on ? {} : { subtasks: false }) }),
    ...chipEdits(s),
  };
}

/** [UI-21] [PROP-14] "Show on each row" (ADR 100): the default chips or the view's own, in row order. */
function chipEdits(s: EditorState) {
  const chips = () => s.draft.chip_props;
  return {
    /** Choosing its own chips starts from the list it kept, or from `defaults` (the default chips' keys) when it has none. */
    setChips(mode: ChipsMode, defaults: readonly string[]) {
      if (mode === 'chosen' && !chips().length) s.draft.chip_props = [...defaults];
      s.draft.chips = mode;
    },
    addChip(key: string) {
      if (!chips().includes(key)) s.draft.chip_props = [...chips(), key];
    },
    removeChip: (key: string) => void (s.draft.chip_props = chips().filter((k) => k !== key)),
    /** Moves a chip to `index` in the row order (a drag), or by `delta` places (⌥← ⌥→), within the list. */
    moveChip(key: string, to: { index: number } | { delta: number }) {
      const from = chips().indexOf(key);
      if (from < 0) return;
      const rest = chips().filter((k) => k !== key);
      const index = Math.max(0, Math.min(rest.length, 'index' in to ? to.index : from + to.delta));
      s.draft.chip_props = [...rest.slice(0, index), key, ...rest.slice(index)];
    },
  };
}

/** [DROP-08] The drop/add rules, as typed. */
function ruleEdits(s: EditorState, ctx: Ctx) {
  const ruleType = (field: string) => ruleFields(ctx()).find((f) => f.name === field)?.type ?? 'text';
  return {
    /** A rule field's type, which decides the actions it offers (and the first, a new row's). */
    ruleType,
    addRule() {
      const used = new Set(s.rules.map((r) => r.field));
      const field = ruleFields(ctx()).find((f) => !used.has(f.name))?.name ?? 'do_date';
      s.rules.push({ field, action: ruleActions(ruleType(field))[0] as DropAction, value: '' });
    },
    setRuleField(r: RuleRow, field: string) {
      Object.assign(r, { field, action: ruleActions(ruleType(field))[0] as DropAction, value: '' });
    },
    setRuleAction: (r: RuleRow, action: DropAction) => void (r.action = action),
    setRuleValue: (r: RuleRow, value: string) => void (r.value = value),
    removeRule: (i: number) => void s.rules.splice(i, 1),
  };
}

/**
 * One opening of the editor on `initial`; `ctx` is read at each use, so a refreshed schema applies. `o.stored`:
 * the stored view's draft, when the editor opens on a view with a draft of its own; Save compares with it (ADR 126);
 * `o.countByDefault`: core's `countByDefault` for the view (asked of core, a new view's too: the ui holds no default).
 */
export function createViewEditor(
  initial: ViewDraft,
  ctx: Ctx,
  tab: EditorTab = 'builder',
  o: { stored?: ViewDraft; countByDefault: CountChoice },
) {
  const { stored = initial, countByDefault } = o;
  const s = openState(initial, ctx, tab);
  const openedRules = copy(initial.drop_rules);
  const parsedRules = computed(() => s.rules.map((r) => ruleFromRow(ctx(), r)));
  const ruleError = computed(() => parsedRules.value.find((p) => !p.ok) as { ok: false; error: string } | undefined);
  const filterError = computed(() => (s.tab === 'builder' ? s.builderError?.error : s.textError) ?? null);
  /** The draft with the rules as typed, once they all read (until then, as it opened). */
  const current = computed<ViewDraft>(() => ({
    ...s.draft,
    drop_rules: parsedRules.value.every((p) => p.ok)
      ? parsedRules.value.map((p) => (p as { ok: true; rule: DropRule }).rule)
      : openedRules,
  }));
  const openedDraft = copy(current.value); // as it opened, the rules as typed
  const openedText = s.text;
  return {
    state: s,
    /** [UI-67] The view's name as it opened, for "Discard your changes to …?". */
    openedName: initial.name,
    /** The draft as it opened: Save of an existing view sends only what differs from it (`changedFields`, ADR 126). */
    opened: copy(stored),
    /** [UI-67] Changed since it opened, including text, a Builder row or a rule that doesn't read yet. */
    hasChanges: computed(
      () =>
        Object.keys(draftChanges(openedDraft, current.value)).length > 0 ||
        s.text !== openedText ||
        s.builderError !== null ||
        ruleError.value !== undefined,
    ),
    filterError,
    ruleError,
    /** The draft as Save would store it; null while the filter or a rule doesn't read. */
    validDraft: computed(() => (filterError.value || ruleError.value ? null : copy(current.value))),
    ...filterEdits(s, ctx),
    ...displayEdits(s, ctx, countByDefault),
    ...ruleEdits(s, ctx),
  };
}

export type ViewEditorSession = ReturnType<typeof createViewEditor>;

/**
 * [DROP-08] Whether Save may store the draft: it has a name, it reads, and the rules written for it work
 * (`check.blocking`) when the save writes the filter or the rules (core's `savesRules`, D99: a rename of a view
 * whose rules stopped fitting since saves). The Save button and the store's `saveView` both ask it.
 */
export function canSave(e: ViewEditorSession, check: RuleCheck | null): boolean {
  const draft = e.validDraft.value;
  return (
    viewShapeProblem({ name: e.state.draft.name }) === null &&
    draft !== null &&
    !(check?.blocking && savesRules(draftChanges(e.opened, draft)))
  );
}
