// Views and built-in seeds (docs/spec/views.md); a task into a view is `into-view.ts`.
import {
  builtinField,
  findField,
  isChipField,
  MATCH_ALL,
  parseFilter,
  validateFilter,
  type ChipField,
  type Filter,
} from '@cinnabar/filter';
import type { Row } from '@cinnabar/storage/adapter';
import { CoreError, type CoreContext } from './context';
import { builtinViewId } from './ids';
import { notDeleted, revived } from './lifecycle';
import { homeZoneSeed, viewsWithChipDates } from './settings';
import { ruleProblems, type DropRule } from './drop-rules';
import { findPropertyByKey, textOrNull, type Schema } from './query';
import { readViewJson, unreadableColumnText, type ViewJsonColumn } from './view-json';
import {
  goneGroupingText,
  groupingOf,
  groupingProblems,
  type GroupBy,
  type GroupSchema,
  type StoredGroupBy,
} from './grouping';
import { appendKey, lastReadableKey, seedKeys } from './ordering';
import { sortingOf, sortProblems, type StoredSort, type ViewSort } from './sorting';
import { chipsModeOf, type ChipsMode } from './view-chips';
import { settingsFields, viewFields } from './view-fields';
import { branchNoticeText, viewBranch } from './view-branch';

/** [VIEW-07] How a view is shown: a list, the only layout; a later one widens this with its control (R-526). */
type Layout = 'list';

/** ADR 250 decision 11: the layouts and the hierarchy modes this version has; absent reads as the default. */
export const knownLayout = (stored: unknown): boolean => stored === null || stored === ('list' satisfies Layout);
export const knownHierarchyMode = (stored: unknown): boolean =>
  stored === null || stored === 'context' || stored === 'flat';

export interface View {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  filter: Filter;
  /** [VIEW-07] As stored (sync and import store anything, lesson 6): `viewShapeProblem` alone decides what it may be (R-526). */
  layout: string;
  layout_opts: Record<string, unknown>;
  /** [VIEW-11] As stored: read it through `sortingOf` (R-72). */
  sort: StoredSort;
  group_by: StoredGroupBy;
  hierarchy_mode: 'context' | 'flat';
  /** [PROP-14] The default chips or the ones chosen for this view (`chip_props`); read by `viewChips`. */
  chips: ChipsMode;
  chip_props: string[];
  drop_rules: DropRule[];
  pinned: boolean;
  sidebar_group_id: string | null;
  order_key: string;
  is_builtin: boolean;
  /** [PROP-12] The stored JSON columns this version couldn't read, each read as its default (ADR 124 decision 6). */
  unreadable?: readonly ViewJsonColumn[];
}

// ---------------------------------------------------------------------------
// Built-in views ([VIEW-01], [VIEW-08]). Defined only through the filter language.

export interface Seed {
  key: string;
  name: string;
  icon: string;
  filter: string;
  sort: ViewSort;
  group_by: GroupBy;
  drop_rules: DropRule[];
  /** [VIEW-21] ADR 248 decision 7: what the sidebar counts unless the view chooses otherwise; none: no count. */
  count?: CountChoice;
  /** [VIEW-08] ADR 245: how it is drawn, when not as a tree (`NEW_VIEW`'s): the Logbook, flat. */
  hierarchy_mode?: 'flat';
}

/** [VIEW-08] The Inbox: newest captures first; subtasks keep the order they were written in. */
const INBOX_SORT: ViewSort = { kind: 'fields', fields: [{ field: 'created_at', dir: 'desc' }], subtasks: false };
const byDoDate: ViewSort = { kind: 'fields', fields: [{ field: 'do_date', dir: 'asc' }] };

/** [VIEW-01] What the Someday view lists: its seed's filter, and the split every count makes (ADR 248 decision 1). */
export const SOMEDAY_FILTER = 'open & someday';

export const BUILTIN_VIEWS: readonly Seed[] = [
  // ADR 019, ADR 020: Inbox, Anytime and Someday are plain filters on inherited fields; Today
  // includes what's due or has a deadline today.
  {
    key: 'inbox',
    name: 'Inbox',
    icon: 'inbox',
    filter: 'open & inbox & no do & no tags & !someday',
    sort: INBOX_SORT,
    group_by: null,
    drop_rules: [],
    count: 'excluding',
  },
  {
    key: 'today',
    name: 'Today',
    icon: 'star',
    count: 'excluding',
    filter: 'open & (do <= today | due <= today | deadline <= today)',
    sort: { kind: 'manual', times: 'asc' },
    group_by: { by: 'root' }, // [VIEW-20] times first
    drop_rules: [{ field: 'do_date', action: 'set', value: { rel: 'today' } }],
  },
  {
    key: 'upcoming',
    name: 'Upcoming',
    icon: 'calendar',
    filter: 'open & do > today',
    sort: byDoDate,
    group_by: { by: 'field', field: 'do_date' },
    drop_rules: [{ field: 'do_date', action: 'set', value: { rel: 'tomorrow' } }],
  },
  {
    key: 'anytime',
    name: 'Anytime',
    icon: 'layers',
    filter: 'open & no do & !someday',
    sort: { kind: 'manual' },
    group_by: { by: 'root' },
    drop_rules: [],
  },
  {
    key: 'someday',
    name: 'Someday',
    icon: 'archive',
    filter: SOMEDAY_FILTER,
    sort: { kind: 'manual' },
    group_by: { by: 'root' },
    drop_rules: [{ field: 'do_date', action: 'clear' }],
  },
  {
    key: 'logbook',
    name: 'Logbook',
    icon: 'check',
    filter: 'done',
    sort: { kind: 'fields', fields: [{ field: 'completed_at', dir: 'desc' }] },
    group_by: null,
    hierarchy_mode: 'flat', // ADR 245: a parent drawn for context would sort by its own completion, not its subtask's
    drop_rules: [{ field: 'status', action: 'set', value: 'done' }],
  }, // [VIEW-15] Every task is always somewhere visible. New tasks created here go to the Inbox ([DROP-12]).
  {
    key: 'all',
    name: 'All tasks',
    icon: 'list',
    filter: '',
    sort: { kind: 'manual' },
    group_by: { by: 'root' },
    drop_rules: [{ field: 'inbox', action: 'set', value: true }],
  },
];

/** [VIEW-02] The built-in view this version knows by `id`, or none (a view of a later version's, or not a built-in one): what Reset asks. */
export const builtinSeedOf = (ctx: CoreContext, id: string): Seed | undefined =>
  BUILTIN_VIEWS.find((s) => builtinViewId(ctx, s.key) === id);

/**
 * [VIEW-21] ADR 248: what the sidebar's badge counts for a view: nothing, its tasks but those in Someday, or all it
 * matches (one number either way; the header shows both, [UI-04]).
 */
export type CountChoice = 'off' | 'excluding' | 'including';

/** A filter written in core's code (a built-in view's, "Pin as view"'s `open`), which names no property and must read. */
export function fixedFilter(text: string): Filter {
  const r = parseFilter(text, { properties: [] });
  if (!r.ok) throw new Error(`The filter “${text}” written in core doesn’t read: ${r.error.message}`);
  return r.filter;
}

/**
 * A new view's settings before the person chooses any ([VIEW-05]–[VIEW-07], [PROP-14]): one copy for the
 * built-in seed, the write of a view input (`operations/views.ts`) and the view editor's new draft (R-68).
 */
export const NEW_VIEW = {
  filter: { all: [] } as Filter,
  sort: { kind: 'manual' } as ViewSort,
  group_by: null as GroupBy,
  hierarchy_mode: 'context' as const,
  chips: 'default' as ChipsMode,
  chip_props: [] as string[],
  drop_rules: [] as DropRule[],
  layout: 'list' as Layout,
  layout_opts: {} as Record<string, unknown>,
  pinned: true,
} as const;

/** What an edit of a view may change: all its input but its group, which is the sidebar's ([DATA-66], ADR 218 decision 11). */
export type ViewEdit = Omit<ViewInput, 'sidebar_group_id'>;

/** [ADR 126] What an edit of a view sends: only the fields it changed. */
export type ViewPatch = Partial<ViewEdit>;

/** A stored view as the input that would store it again, but its group: what an edit's patch is laid over (ADR 126). */
export const viewInputOf = (v: View, schema: GroupSchema): ViewEdit => ({
  name: v.name,
  filter: v.filter,
  icon: v.icon,
  sort: sortingOf(v),
  group_by: groupingOf(v, schema),
  hierarchy_mode: v.hierarchy_mode,
  chips: v.chips,
  chip_props: [...v.chip_props],
  drop_rules: v.drop_rules as DropRule[],
  layout: v.layout,
  layout_opts: v.layout_opts,
  pinned: v.pinned,
});

/** The seed values for filter, display settings and drop rules ([VIEW-03]). */
export function seedSettings(seed: Seed): Row {
  return {
    filter: JSON.stringify(fixedFilter(seed.filter)),
    layout: NEW_VIEW.layout,
    layout_opts: JSON.stringify(NEW_VIEW.layout_opts),
    sort: JSON.stringify(seed.sort),
    group_by: JSON.stringify(seed.group_by),
    hierarchy_mode: seed.hierarchy_mode ?? NEW_VIEW.hierarchy_mode,
    chips: NEW_VIEW.chips, // [PROP-14] ADR 100
    chip_props: JSON.stringify(NEW_VIEW.chip_props),
    drop_rules: JSON.stringify(seed.drop_rules),
  };
}

/** [VIEW-02] A built-in view's row as the app first makes it (`keys` from `seedKeys`, the same on every device). */
export function builtinViewRow(seed: Seed, i: number, keys: readonly string[]): Row {
  return {
    name: seed.name,
    icon: seed.icon,
    color: null,
    ...seedSettings(seed),
    pinned: 1,
    sidebar_group_id: null,
    order_key: keys[i] as string,
    is_builtin: 1,
    ...revived('view'),
  };
}

/**
 * [VIEW-02] [DATA-42] Writes a new account's built-in views and its home time zone (this device's, `homeZoneSeed`), once:
 * when this device creates the account (ADR 083, ADR 128 decision 3), never when one is opened or restored, so a device
 * that hasn't synced yet can't write over the account's own edits and deletions. Ids come from the view key and the
 * setting's key, so they are permanent.
 */
export async function seedNewAccount(ctx: CoreContext): Promise<void> {
  const keys = seedKeys(BUILTIN_VIEWS.length);
  await ctx.storage.mutate([
    ...BUILTIN_VIEWS.map((seed, i) => ({
      type: 'upsert' as const,
      table: 'view' as const,
      id: builtinViewId(ctx, seed.key),
      values: builtinViewRow(seed, i, keys),
    })),
    ...homeZoneSeed(ctx),
  ]);
}

function decodeView(r: Row): View {
  const unreadable: ViewJsonColumn[] = [];
  /** ADR 124 decision 6: a column its readers can't take reads as its default, and the view needs repair. */
  const json = <T>(column: ViewJsonColumn, fallback: T): T => {
    const raw = r[column];
    if (typeof raw !== 'string' || raw === '') return fallback;
    const read = readViewJson(column, raw);
    if ('value' in read) return read.value as T; // of the column's form
    unreadable.push(column);
    return fallback;
  };
  const view: View = {
    id: r.id as string,
    name: typeof r.name === 'string' ? r.name : '', // none: a view without a name, shown as such (B-04)
    icon: (r.icon as string | null) ?? null,
    color: (r.color as string | null) ?? null,
    filter: json<Filter>('filter', MATCH_ALL),
    layout: textOrNull(r.layout) ?? NEW_VIEW.layout, // a column a write always sets: missing only in a row older than it
    layout_opts: json<Record<string, unknown>>('layout_opts', NEW_VIEW.layout_opts),
    sort: json<StoredSort>('sort', NEW_VIEW.sort),
    group_by: json<StoredGroupBy>('group_by', NEW_VIEW.group_by),
    hierarchy_mode: r.hierarchy_mode === 'flat' ? 'flat' : NEW_VIEW.hierarchy_mode,
    chips: chipsModeOf(r.chips),
    chip_props: json<string[]>('chip_props', [...NEW_VIEW.chip_props]),
    drop_rules: json<DropRule[]>('drop_rules', [...NEW_VIEW.drop_rules]),
    pinned: r.pinned === 1,
    sidebar_group_id: (r.sidebar_group_id as string | null) ?? null,
    order_key: r.order_key as string,
    is_builtin: r.is_builtin === 1,
  };
  return unreadable.length ? { ...view, unreadable } : view;
}

/**
 * [PROP-28] ADR 201 decision 2: the dates a row showed whatever its chips before ADR 201, by name (not the defaults, which may
 * change): a chosen list without its mark reads with them.
 */
// arch-exception(builtin-field-list): a fact of the past, the dates every row showed before ADR 201 (review F4 of e39cbb6), not a catalogue list: deriving it from today's chip defaults would change it with them
const KEPT_DATES = ['due_date', 'deadline'] as const satisfies readonly ChipField[];

/**
 * [PROP-28] Views as read: a chosen, readable list whose view has no mark (from before ADR 201) with the kept dates appended,
 * each only if absent. Only a read: a save of the view's chips writes the list as read, with its mark (`updateView`).
 */
async function withKeptDates(ctx: CoreContext, views: View[]): Promise<View[]> {
  const chosen = views.filter((v) => v.chips === 'chosen' && !v.unreadable?.includes('chip_props'));
  const marked = await viewsWithChipDates(
    ctx,
    chosen.map((v) => v.id),
  );
  const kept = (v: View) => [...v.chip_props, ...KEPT_DATES.filter((k) => !v.chip_props.includes(k))];
  return views.map((v) => (chosen.includes(v) && !marked.has(v.id) ? { ...v, chip_props: kept(v) } : v));
}

/**
 * [PROP-28] The live views as stored, without the kept dates read in: for a writer that changes a stored value in place (a
 * property rename), which must not write what is only read (review F1 of 0087342). Everything else reads `loadViews`.
 */
export async function loadStoredViews(ctx: CoreContext): Promise<View[]> {
  const rows = await ctx.storage.query({
    sql: `SELECT * FROM view WHERE ${notDeleted()} ORDER BY order_key, id`,
    params: [],
  });
  return rows.map(decodeView);
}

/** The live views as read ([PROP-28]: a chosen list from before ADR 201 with its kept dates). */
export async function loadViews(ctx: CoreContext): Promise<View[]> {
  return withKeptDates(ctx, await loadStoredViews(ctx));
}

export async function getView(ctx: CoreContext, id: string): Promise<View> {
  const view = await findView(ctx, id);
  if (!view) throw new CoreError('That view doesn’t exist.');
  return view;
}

/** A live view by id, or undefined when there is none (deleted, or not yet synced here): for a reader that goes on without it. */
export async function findView(ctx: CoreContext, id: string): Promise<View | undefined> {
  const [row] = await ctx.storage.query({ sql: `SELECT * FROM view WHERE id = ? AND ${notDeleted()}`, params: [id] });
  if (!row) return undefined;
  const [view] = await withKeptDates(ctx, [decodeView(row)]);
  return view; // one in, one out
}

// ---------------------------------------------------------------------------
// Creating and editing views ([VIEW-05]–[VIEW-07], [PROP-12]–[PROP-14], [DROP-08])

export interface ViewInput {
  name: string;
  filter: Filter;
  icon?: string | null;
  sort?: ViewSort;
  group_by?: GroupBy;
  hierarchy_mode?: 'context' | 'flat';
  chips?: ChipsMode;
  chip_props?: string[];
  drop_rules?: DropRule[];
  /** [VIEW-07] Checked at the write by `viewShapeProblem` (only `list`), as an import or an older view may name another. */
  layout?: string;
  layout_opts?: Record<string, unknown>;
  sidebar_group_id?: string | null;
  pinned?: boolean;
}

/** A view's fields that point at nothing: a deleted property, say ([PROP-12]). */
export function viewProblems(
  schema: Schema,
  view: Pick<View, 'filter' | 'sort' | 'group_by' | 'chips' | 'chip_props' | 'drop_rules' | 'unreadable'>,
): string[] {
  const known = (field: string) => findField(schema.filter, field) !== undefined;
  const problems = (view.unreadable ?? []).map((c) => unreadableColumnText(c)); // ADR 124 decision 6
  problems.push(...validateFilter(view.filter, schema.filter).map((i) => i.message));
  for (const r of settingsFields(view)) if (!known(r)) problems.push(`Unknown field "${r}".`);
  // [PROP-14] R-361: a chosen built-in that can't be a chip draws nothing (`viewChips`): said, as `setBuiltinChip` refuses it
  if (view.chips === 'chosen')
    for (const k of view.chip_props) if (builtinField(k) && !isChipField(k)) problems.push(`${k} can’t be a chip.`);
  // [PROP-22] A key the app now reserves: say which, so the fix (a rename) is clear. A built-in field's name means the built-in (Q65).
  const reserved = (key: string) =>
    findPropertyByKey({ properties: schema.flagged }, key, { flagged: false }) !== undefined; // the flagged list is the one searched
  for (const f of new Set(viewFields(view)))
    if (!builtinField(f) && reserved(f))
      problems.push(`Uses “${f}”, a key the app now reserves: rename it in Settings → Properties.`);
  problems.push(
    ...sortProblems(view),
    ...groupingProblems(view, schema.filter),
    ...ruleProblems(schema.filter, view.drop_rules),
  ); // [VIEW-11] [VIEW-18] [DROP-06]
  const branch = viewBranch(schema, view);
  if (branch?.state === 'gone') problems.push(branchNoticeText({ state: branch.state, title: branch.title })); // [VIEW-17]
  return [...new Set(problems)];
}

/**
 * [PROP-12] [VIEW-11] [VIEW-18] What saving a view writes besides the person's changes, so a stored setting this
 * version reads otherwise is written as read: a sort or grouping it can't use, a JSON column it can't parse (ADR 124).
 * `updateView` lays the changes over it, from the view as stored when it writes, so any save repairs it (Q74).
 */
export function viewRepairPatch(v: View, schema: GroupSchema): ViewPatch {
  const unreadable = new Set(v.unreadable ?? []);
  return {
    ...(unreadable.has('filter') ? { filter: v.filter } : {}),
    ...(unreadable.has('layout_opts') ? { layout_opts: v.layout_opts } : {}),
    ...(unreadable.has('sort') || sortProblems(v).length ? { sort: sortingOf(v) } : {}),
    ...(unreadable.has('group_by') || groupingProblems(v, schema).length ? { group_by: groupingOf(v, schema) } : {}),
    ...(unreadable.has('chip_props') ? { chip_props: [...v.chip_props] } : {}),
    ...(unreadable.has('drop_rules') ? { drop_rules: [...v.drop_rules] } : {}),
  };
}

/** [PROP-12] Views that refer to something that no longer exists are flagged, not changed. */
export const viewNeedsRepair = (schema: Schema, view: View) => viewProblems(schema, view).length > 0;

/**
 * [PROP-18] [VIEW-18] Whether a view's list can't be read: it needs repair for more than a grouping gone, which still
 * lists its tasks, ungrouped (ADR 212 decision 17; `goneGroupingText`). What the list and its lingering rows ask.
 */
export const listNeedsRepair = (schema: Schema, view: View): boolean =>
  viewProblems(schema, goneGroupingText(view, schema) === undefined ? view : { ...view, group_by: null }).length > 0;

/** The order key of a new view `id`: after every other (ADR 081). */
export async function nextViewOrder(ctx: CoreContext, id: string): Promise<string> {
  const rows = await ctx.storage.query<{ k: string | null }>({
    sql: `SELECT order_key AS k FROM view WHERE ${notDeleted()} ORDER BY order_key`,
    params: [],
  });
  return appendKey(lastReadableKey(rows.map((r) => r.k)), id); // Q44: after the last key that reads
}

/** The order key of a new sidebar group `id`: after every other (ADR 081). */
export const nextSidebarGroupOrder = async (ctx: CoreContext, id: string): Promise<string> =>
  appendKey(lastReadableKey((await loadSidebarGroups(ctx)).map((g) => g.order_key)), id); // Q44

export type SidebarGroupRow = { id: string; name: string; order_key: string } & Record<string, string>;

export async function loadSidebarGroups(ctx: CoreContext): Promise<SidebarGroupRow[]> {
  return ctx.storage.query<SidebarGroupRow>({
    sql: `SELECT id, name, order_key FROM sidebar_group WHERE ${notDeleted()} ORDER BY order_key, id`,
    params: [],
  });
}

/** [UI-96] ADR 187 point 3: whether a view offers *New task* by the floating + or the header's button: all but the Logbook. */
export const offersNewTask = (ctx: CoreContext, viewId: string): boolean => viewId !== builtinViewId(ctx, 'logbook');

/** A view input's display settings, what it leaves out taken from `NEW_VIEW` (R-68: the one place a write applies the defaults). */
export const filled = (v: ViewInput) => ({
  layout_opts: v.layout_opts ?? NEW_VIEW.layout_opts,
  sort: v.sort ?? NEW_VIEW.sort,
  group_by: v.group_by ?? NEW_VIEW.group_by,
  hierarchy_mode: v.hierarchy_mode ?? NEW_VIEW.hierarchy_mode,
  chips: v.chips ?? NEW_VIEW.chips,
  chip_props: v.chip_props ?? NEW_VIEW.chip_props,
  drop_rules: v.drop_rules ?? NEW_VIEW.drop_rules,
});

/**
 * [DROP-08] [UI-21] The view a write of `input` stores, over `base` (the stored view, for an edit), its defaults as
 * `filled` applies them: what the editor's rule check and preview look at (§2: a preview asks what the write does; R-334).
 */
export function viewAsStored(input: ViewInput, base: View = UNSTORED): View {
  const f = filled(input);
  const own = { icon: input.icon, pinned: input.pinned, sidebar_group_id: input.sidebar_group_id };
  const given = Object.fromEntries(Object.entries(own).filter(([, v]) => v !== undefined));
  const { unreadable: _repaired, ...stored } = base; // the write repairs what was unreadable
  return {
    ...stored,
    ...given,
    ...f,
    id: base.id,
    name: input.name.trim(),
    filter: input.filter,
    layout: NEW_VIEW.layout,
    layout_opts: input.layout_opts ?? base.layout_opts,
  };
}
/** What a view not stored yet has where its input says nothing: no id, place or icon; `NEW_VIEW`'s layout options. */
const UNSTORED: View = {
  id: '(new)',
  name: '',
  icon: null,
  color: null,
  filter: NEW_VIEW.filter,
  layout: NEW_VIEW.layout,
  layout_opts: NEW_VIEW.layout_opts,
  sort: NEW_VIEW.sort,
  group_by: NEW_VIEW.group_by,
  hierarchy_mode: NEW_VIEW.hierarchy_mode,
  chips: NEW_VIEW.chips,
  chip_props: NEW_VIEW.chip_props,
  drop_rules: NEW_VIEW.drop_rules,
  pinned: NEW_VIEW.pinned,
  sidebar_group_id: null,
  order_key: '',
  is_builtin: false,
};

/** [DROP-08] D99: whether a save writes what the rule check reads (the filter or the rules): only then may it be refused for them. */
export const savesRules = (patch: Partial<Pick<ViewInput, 'filter' | 'drop_rules'>>): boolean =>
  patch.filter !== undefined || patch.drop_rules !== undefined;

/**
 * [VIEW-02] The view to open when the open one is gone: the last one opened (`last`), else Today (which may have been
 * deleted), else the first left; '' when there is none.
 */
export function viewToOpen(
  views: readonly { id: string }[],
  last: string | null | undefined,
  ctx: CoreContext,
): string {
  const today = builtinViewId(ctx, 'today');
  return views.find((v) => v.id === last)?.id ?? views.find((v) => v.id === today)?.id ?? views[0]?.id ?? '';
}
