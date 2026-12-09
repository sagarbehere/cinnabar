// Domain operations on views and sidebar groups, addressed by id (ADR 077). Each runs inside the
// caller's transaction, so a command stays one undo step. What a view may be is checked here for
// every writer: the app's editor and the agent pass through `checkView`, and an import through
// `viewShapeProblem` (`import-checks.ts`).
import type { Changed } from '../changed';
import { CoreError, type CoreContext } from '../context';
import { deleted, notDeleted } from '../lifecycle';
import { liveTask } from '../live-tasks';
import { compareOrder, keyAmong, seedKeys, type Position } from '../ordering';
import { groupViews, sectionViews, viewGroupProblem } from '../sidebar-order';
import type { Schema } from '../query';
import { groupingProblems, type GroupBy } from '../grouping';
import type { Tx } from '../tx';
import {
  BUILTIN_VIEWS,
  builtinSeedOf,
  builtinViewRow,
  fixedFilter,
  getView,
  NEW_VIEW,
  viewInputOf,
  filled,
  savesRules,
  type View,
  type ViewPatch,
  nextSidebarGroupOrder,
  loadSidebarGroups,
  loadStoredViews,
  viewAsStored,
  nextViewOrder,
  seedSettings,
  viewProblems,
  viewRepairPatch,
  type ViewInput,
} from '../views';
import { builtinViewId } from '../ids';
import { markChipDatesTx } from '../settings';
import { blockingRuleProblem } from '../rule-check';
import { oneLineName } from '../one-line';

/**
 * What a view's name and layout need, or null ([VIEW-06], [VIEW-07]): every write of a view asks it, and
 * an import of every view in the file ([EXP-09], ADR 088). Only the list layout exists, and it needs no
 * options; a later layout brings its options' check with it (R-87). Its rules and fields are
 * `viewProblems`'s: a view that refers to something gone is kept and shown as needing repair ([PROP-18]),
 * so an import doesn't refuse it.
 */
export function viewShapeProblem(v: { name: string; layout?: string | undefined }): string | null {
  if (!oneLineName(v.name)) return 'A view needs a name.'; // [DATA-68] judged as it will be stored
  return (v.layout ?? NEW_VIEW.layout) === 'list' ? null : 'A view is shown as a list; this one names another layout.';
}

/** What a sidebar group's name needs, or null: for creating one and for an import ([EXP-09]). */
export const groupNameProblem = (name: string): string | null => (oneLineName(name) ? null : 'A group needs a name.');

function checkView(schema: Schema, v: ViewInput): void {
  const shape = viewShapeProblem(v);
  if (shape) throw new CoreError(shape);
  const f = filled(v);
  const problems = viewProblems(schema, {
    filter: v.filter,
    sort: f.sort,
    group_by: f.group_by,
    chips: f.chips,
    chip_props: f.chip_props,
    drop_rules: f.drop_rules,
  });
  if (problems.length) throw new CoreError(problems[0] as string);
}

/** [DROP-08] D99: a write of a view's filter or rules is refused when they block (the editor's warning), for every writer. */
async function checkRules(ctx: CoreContext, schema: Schema, view: View): Promise<void> {
  const problem = await blockingRuleProblem(ctx, schema, view);
  if (problem) throw new CoreError(problem);
}

/** The display columns a view's input sets, as stored ([VIEW-05]–[VIEW-07]); [PROP-14] new views use the default chips. */
const viewColumns = (v: ViewInput) => {
  const f = filled(v);
  return {
    name: oneLineName(v.name), // [DATA-68]
    filter: JSON.stringify(v.filter),
    layout: NEW_VIEW.layout,
    layout_opts: JSON.stringify(f.layout_opts),
    sort: JSON.stringify(f.sort),
    group_by: JSON.stringify(f.group_by),
    hierarchy_mode: f.hierarchy_mode,
    chips: f.chips,
    chip_props: JSON.stringify(f.chip_props),
    drop_rules: JSON.stringify(f.drop_rules),
  };
};

/**
 * Creates a view, on the default chips unless it says otherwise ([PROP-14], ADR 100). `pinned` is
 * required: the app's new view as its editor's switch says, on to start with ([VIEW-16]); the agent's only when asked (N3, [AGENT-13]).
 */
export async function createView(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: ViewInput & { pinned: boolean },
): Promise<string> {
  checkView(schema, input);
  await checkRules(ctx, schema, viewAsStored(input));
  // [DATA-66] R-522: the one check of a view's group, as moving one asks it (a group deleted on another device meanwhile)
  const group = input.sidebar_group_id ?? null;
  const groupProblem =
    group === null ? null : viewGroupProblem({ is_builtin: false }, group, await loadSidebarGroups(ctx));
  if (groupProblem) throw new CoreError(groupProblem);
  const id = ctx.ids();
  tx.insert(
    'view',
    {
      ...viewColumns(input),
      icon: input.icon ?? null,
      color: null,
      pinned: input.pinned ? 1 : 0,
      sidebar_group_id: group,
      order_key: await nextViewOrder(ctx, id),
      is_builtin: 0,
    },
    id,
  );
  await markChipDatesTx(tx, ctx, id); // [PROP-28] its list is this build's: read exactly
  return id;
}

/**
 * The columns a patch names, and only those (ADR 126: an edit sends what changed; §4 rule 1): a column the
 * patch leaves out keeps its stored value, so another device's change to it survives this save.
 */
const namedColumns = (merged: ViewInput, patch: ViewPatch) => {
  const named = patch as Record<string, unknown>;
  return Object.fromEntries(Object.entries(viewColumns(merged)).filter(([column]) => named[column] !== undefined));
};

/**
 * Saves an edited view (built-in views too: they can be edited, not deleted): what the editor changed (ADR 138), over
 * what saving the view as stored now repairs ([VIEW-11], [VIEW-18]; ADR 126, Q74): decided here, at the write, for
 * every saver, so a repair another device made meanwhile isn't undone from a stale copy.
 */
export async function updateView(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: string; view: Changed<ViewPatch> },
): Promise<void> {
  const { id } = input;
  const stored = await getView(ctx, id);
  const patch: ViewPatch = { ...viewRepairPatch(stored, schema.filter), ...input.view };
  const merged: ViewInput = { ...viewInputOf(stored, schema.filter), ...patch }; // checked as it will be stored
  checkView(schema, merged);
  if (savesRules(patch)) await checkRules(ctx, schema, viewAsStored(merged, stored)); // D99: not a rename's
  const savesChips = patch.chips !== undefined || patch.chip_props !== undefined;
  await tx.update('view', id, {
    ...namedColumns(merged, patch),
    ...(savesChips ? { chip_props: JSON.stringify(merged.chip_props) } : {}), // [PROP-28] the list as read (with the kept dates), now marked
    ...(patch.icon !== undefined ? { icon: patch.icon } : {}),
    ...(patch.pinned !== undefined ? { pinned: patch.pinned ? 1 : 0 } : {}),
  });
  if (savesChips) await markChipDatesTx(tx, ctx, id); // [PROP-28] a date removed here stays removed
}

/** [VIEW-02] Any view can be deleted, built-in ones too (ADR 032); "Restore built-in views" brings those back. */
export async function deleteView(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  await getView(ctx, input.id); // throws if it doesn't exist
  await tx.update('view', input.id, deleted('view'));
}

/**
 * [VIEW-18] [UI-04] ADR 212's amendment, point 11: a view's grouping set alone (the pill's menu, *Group by…*), as the
 * editor's Save writes it: the grouping is one whole value (§4 rule 2), checked as a save checks it; nothing else written.
 */
export async function setViewGrouping(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: string; group_by: GroupBy },
): Promise<void> {
  await getView(ctx, input.id); // throws if it doesn't exist
  const problems = groupingProblems({ group_by: input.group_by }, schema.filter);
  if (problems.length) throw new CoreError(problems[0] as string);
  await tx.update('view', input.id, { group_by: JSON.stringify(input.group_by) });
}

/** [VIEW-16] Puts a view in the sidebar, or takes it out; built-in views too. */
export async function setViewPinned(tx: Tx, ctx: CoreContext, input: { id: string; pinned: boolean }): Promise<void> {
  await getView(ctx, input.id);
  await tx.update('view', input.id, { pinned: input.pinned ? 1 : 0 });
}

/**
 * [VIEW-01] ADR 228: a view's icon, by its name, written alone (one scalar: the later write wins). The name isn't checked
 * against the set the app draws: that is ui's, and a name it doesn't know is drawn as the filter icon and kept.
 */
export async function setViewIcon(tx: Tx, ctx: CoreContext, input: { id: string; icon: string }): Promise<void> {
  await getView(ctx, input.id);
  await tx.update('view', input.id, { icon: input.icon });
}

/** [VIEW-03] Restores a built-in view's filter, display settings and drop rules, and its icon ([VIEW-01], ADR 228 decision 4); not its name. */
export async function resetView(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  const seed = builtinSeedOf(ctx, input.id);
  if (!seed) {
    // The agent, or a stale target: a built-in a later version added, or anything else.
    const [row] = await ctx.storage.query<{ is_builtin: number | null }>({
      sql: `SELECT is_builtin FROM view WHERE id = ? AND ${notDeleted()}`,
      params: [input.id],
    });
    throw new CoreError(
      row?.is_builtin === 1
        ? 'This view was made by a newer version, which can reset it.'
        : 'Only built-in views can be reset to their defaults.',
    );
  }
  await tx.update('view', input.id, { ...seedSettings(seed), icon: seed.icon });
}

/**
 * [VIEW-02] Brings back every built-in view this account doesn't have live, as the app first made it,
 * pinned: a deleted one, and one a later version added that this account never had (ADR 083).
 * Returns how many.
 */
export async function restoreBuiltinViews(tx: Tx, ctx: CoreContext): Promise<number> {
  const ids = BUILTIN_VIEWS.map((s) => builtinViewId(ctx, s.key));
  const live = new Set(
    (
      await ctx.storage.query<{ id: string }>({
        sql: `SELECT id FROM view WHERE ${notDeleted()} AND id IN (${ids.map(() => '?').join(', ')})`,
        params: ids,
      })
    ).map((r) => r.id),
  );
  const keys = seedKeys(BUILTIN_VIEWS.length);
  let n = 0;
  for (const [i, seed] of BUILTIN_VIEWS.entries()) {
    const id = ids[i] as string;
    if (live.has(id)) continue;
    await tx.upsert('view', id, builtinViewRow(seed, i, keys));
    n++;
  }
  return n;
}

/** A sidebar group, last in the sidebar. */
export async function createSidebarGroup(tx: Tx, ctx: CoreContext, input: { name: string }): Promise<string> {
  const problem = groupNameProblem(input.name);
  if (problem) throw new CoreError(problem);
  const id = ctx.ids();
  return tx.insert(
    'sidebar_group',
    { name: oneLineName(input.name), order_key: await nextSidebarGroupOrder(ctx, id) },
    id,
  );
}

/** The live sidebar groups in drawn order, after checking `id` is one of them ([DATA-66]: a deleted or unknown group is refused). */
async function groupsWith(ctx: CoreContext, id: string) {
  const groups = (await loadSidebarGroups(ctx)).sort(compareOrder);
  if (!groups.some((g) => g.id === id)) throw new CoreError('That sidebar group doesn’t exist.');
  return groups;
}

/** [DATA-44] Renames a sidebar group, its name checked as a new group's: its name alone is written. */
export async function renameSidebarGroup(tx: Tx, ctx: CoreContext, input: { id: string; name: string }): Promise<void> {
  const problem = groupNameProblem(input.name);
  if (problem) throw new CoreError(problem);
  await groupsWith(ctx, input.id);
  await tx.update('sidebar_group', input.id, { name: oneLineName(input.name) }); // [DATA-68]
}

/** [DATA-67] Deletes a sidebar group's row, and only it: its views read as in "Saved views" until an undo brings it back. */
export async function deleteSidebarGroup(tx: Tx, ctx: CoreContext, input: { id: string }): Promise<void> {
  await groupsWith(ctx, input.id);
  await tx.update('sidebar_group', input.id, deleted('sidebar_group'));
}

/** [DATA-66] Moves a sidebar group among the groups, to `position` (by a neighbour the person sees): its key alone is written. */
export async function moveSidebarGroup(
  tx: Tx,
  ctx: CoreContext,
  input: { id: string; position: Position },
): Promise<void> {
  const groups = await groupsWith(ctx, input.id);
  await tx.update('sidebar_group', input.id, {
    order_key: await keyAmong(tx, 'sidebar_group', groups, input),
  });
}

/** [DATA-66] Moves a view within its section (the built-in views, or its group), to `position`: its key alone is written. */
export async function moveView(tx: Tx, ctx: CoreContext, input: { id: string; position: Position }): Promise<void> {
  const view = await getView(ctx, input.id);
  const among = sectionViews(await loadStoredViews(ctx), await loadSidebarGroups(ctx), view);
  await tx.update('view', input.id, { order_key: await keyAmong(tx, 'view', among, input) });
}

/**
 * [DATA-66] Moves a view of yours to a sidebar group (null: "Saved views"), last there unless `position` names a place: its
 * group and its key, written together. The one writer of a view's group once it is made (`createView` writes the first).
 */
export async function moveViewToGroup(
  tx: Tx,
  ctx: CoreContext,
  input: { id: string; group: string | null; position?: Position },
): Promise<void> {
  const view = await getView(ctx, input.id);
  const groups = (await loadSidebarGroups(ctx)).sort(compareOrder);
  const problem = viewGroupProblem(view, input.group, groups);
  if (problem) throw new CoreError(problem);
  const among = groupViews(await loadStoredViews(ctx), groups, input.group);
  const order_key = await keyAmong(tx, 'view', among, { id: input.id, position: input.position ?? 'last' });
  await tx.update('view', input.id, { sidebar_group_id: input.group, order_key });
}

/** [VIEW-05] "Pin as view": a view of the open tasks in the task's subtree, named after it, in the chosen group, pinned. */
export async function pinTaskAsView(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { taskId: string; groupId: string | null },
): Promise<string> {
  const { taskId, groupId } = input;
  const task = await liveTask(ctx, taskId);
  return createView(tx, ctx, schema, {
    name: task.title,
    icon: 'project',
    filter: { all: [fixedFilter('open'), { under: taskId }] },
    group_by: null,
    sidebar_group_id: groupId,
    pinned: true,
  });
}
