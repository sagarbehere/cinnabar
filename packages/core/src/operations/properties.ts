// Domain operations on properties, addressed by id (ADR 077). Each runs inside the caller's
// transaction, so a command stays one undo step. The seed and the test core create properties
// through `createProperty` too.
import {
  asPropId,
  type PropId,
  builtinField,
  keyProblem,
  looseLabel,
  OPTION_COLORS,
  propertyTypeProblem,
  renameSqlKey,
  typeLabel,
} from '@cinnabar/filter';
import { sameJson } from '../json';
import { storedGroupField } from '../grouping';
import { sortingOf } from '../sorting';
import { CoreError, type CoreContext } from '../context';
import { deleted, notDeleted, revived } from '../lifecycle';
import { taskPropId } from '../ids';
import { convertValue, isSafeTypeChange, optionCounts, optionInUseText, viewsTakingKey } from '../properties';
import { storedValues } from '../stored-values';
import { readAheadTx } from '../chunks';
import { findPropertyByKey, propertyById, type PropertyDef, type Schema, type SelectOptionDef } from '../query';
import {
  clearOptionRows,
  deleteOptionRows,
  optionRowsOf,
  readPropertyRowsTx,
  writeOptionRows,
  type PropertyRows,
} from '../task-options';
import { nextPropertyOrder } from '../tasks';
import type { Tx } from '../tx';
import { mapFilterFields } from '../view-fields';
import { loadStoredViews } from '../views';
import { oneLineName, type NamedRow } from '../one-line';
import type { Row } from '@cinnabar/storage/adapter';

export interface NewProperty {
  key: string;
  name: string;
  type: PropertyDef['type'];
  options?: readonly { label: string; color?: string }[];
  showAsChip?: boolean;
}

/** [DATA-26] Why a key can't be a property's key, in a write's words, or null. */
function propertyKeyProblem(key: string): string | null {
  const problem = keyProblem(key);
  return problem ? `“${key}” can’t be a property key. ${problem}` : null;
}

/**
 * What the parts of a property definition other than its key need, or null ([DATA-11]): a name, one of
 * the property types, a label on every option. Only the parts given are checked, so every write asks it
 * of exactly what it will store: creating and importing a definition (all of them, through
 * `propertyDefProblem`) and an edit (what it changes, R-94), which so never refuses a value it leaves alone.
 */
function propertyPartsProblem(parts: {
  name?: string;
  type?: unknown;
  options?: readonly OptionPart[];
}): string | null {
  if (parts.name !== undefined && !oneLineName(parts.name)) return 'A property needs a name.'; // [DATA-68]
  if (parts.type !== undefined) {
    const problem = propertyTypeProblem(parts.type);
    if (problem) return problem;
  }
  if (parts.options?.some((o) => !oneLineName(o.label))) return 'Every option needs a label.';
  // [DATA-12] A colour this version can't draw is refused when written; one already stored reads as muted (`optionColor`).
  const odd = parts.options?.find((o) => o.color && !OPTION_COLORS.some((c) => c === o.color)); // none ('' too, which the writers drop) is no colour
  return odd
    ? `An option's color must be one of ${OPTION_COLORS.join(', ')}; “${odd.label}” has “${String(odd.color)}”.`
    : null;
}

/**
 * [PROP-02] Options a person saves (a property made, its options edited) can't have two labels alike as `findOption` finds
 * one, case and spacing ignored. Not an import's check: a backup made before this rule restores as it was, and a label typed
 * finds of two alike only the one it matches exactly, else neither (`findOption`; the owner, 2026-11-21, R-507).
 */
function optionLabelsProblem(options: readonly { label: string }[] | undefined): string | null {
  const seen = new Set<string>();
  for (const o of options ?? []) {
    if (seen.has(looseLabel(o.label))) return `Two options can’t both be called “${oneLineName(o.label)}”.`;
    seen.add(looseLabel(o.label));
  }
  return null;
}

/** An option as a write or an import gives it: its colour unchecked until `propertyPartsProblem` asks. */
type OptionPart = { label: string; color?: unknown };

/**
 * What a property definition needs, or null ([DATA-11], [DATA-26]): a valid key, and what
 * `propertyPartsProblem` asks of the rest. Creating a property asks it, and an import of every property in
 * the file ([EXP-09], ADR 088); uniqueness of the key is the creation's ([DATA-39] repairs it after sync).
 */
export function propertyDefProblem(def: {
  key: string;
  name: string;
  type: unknown;
  options: readonly OptionPart[];
}): string | null {
  return propertyKeyProblem(def.key) ?? propertyPartsProblem(def);
}

function checkNewKey(schema: Schema, key: string): void {
  const problem = propertyKeyProblem(key); // [DATA-26]
  if (problem) throw new CoreError(problem);
  if (findPropertyByKey(schema, key, { flagged: true }))
    throw new CoreError(`A property with key "${key}" already exists.`);
}

/** [DATA-11] [DATA-12] Creates a property after every other; returns its id. */
export async function createProperty(tx: Tx, ctx: CoreContext, schema: Schema, input: NewProperty): Promise<PropId> {
  const problem = propertyDefProblem({ ...input, options: input.options ?? [] }) ?? optionLabelsProblem(input.options);
  if (problem) throw new CoreError(problem);
  checkNewKey(schema, input.key);
  const options = (input.options ?? []).map((o) => ({
    id: ctx.ids(),
    label: oneLineName(o.label),
    ...(o.color ? { color: o.color } : {}),
  })); // on one line, as an edit stores it ([DATA-68])
  const id = asPropId(ctx.ids()); // a new property's id
  await tx.insert(
    'property_def',
    {
      key: input.key,
      name: oneLineName(input.name), // on one line, as an edit stores it ([DATA-68])
      type: input.type,
      options: JSON.stringify(options),
      default_value: null,
      show_as_chip: input.showAsChip ? 1 : 0,
      order_key: nextPropertyOrder(schema, id),
    },
    id,
  );
  return id;
}

export type RenamedKey =
  | { renamed: true }
  /** Nothing was written: views use the new key and would start reading this property ([PROP-24]). */
  | { needsConfirmation: { views: string[] } };

/**
 * Renames a property's key and rewrites every view that refers to it ([PROP-05]–[PROP-07]). Stored
 * values are untouched: they reference the property's id ([DATA-22]). When views already use the
 * new key, they would start reading this property: unless `confirmed`, nothing is written and the
 * result names them, so the app asks and the agent can say so ([PROP-24], ADR 069).
 */
export async function renamePropertyKey(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: PropId; key: string; confirmed?: boolean | undefined },
): Promise<RenamedKey> {
  const p = propertyById(schema, input.id); // [PROP-22] a flagged key is renamed to fix it
  if (input.key === p.key) return { renamed: true };
  checkNewKey(schema, input.key);
  const views = input.confirmed === true ? [] : await viewsTakingKey(ctx, input.key);
  if (views.length) return { needsConfirmation: { views } };
  await tx.update('property_def', p.id, { key: input.key });
  // [PROP-22] A key that is a built-in field's name means the built-in in every view (Q65), so no view follows it.
  if (!builtinField(p.key)) await renameKeyInViews(tx, ctx, p.key, input.key);
  return { renamed: true };
}

/**
 * Rewrites every view that names `oldKey`, writing only the columns the rename changes (§4 rule 1). Every
 * view, not only those that use it: a view on the default chips keeps its chosen list for switching back,
 * which uses nothing but must follow the rename ([PROP-14], ADR 100). Each column is compared with its value
 * as read, not left to `Tx`, which compares with the stored text: a column this version can't read reads as
 * its default (ADR 124 decision 6), and a rename mustn't write that default over what another version stored.
 */
async function renameKeyInViews(tx: Tx, ctx: CoreContext, oldKey: string, newKey: string): Promise<void> {
  const rename = (field: string) => (field === oldKey ? newKey : field);
  for (const v of await loadStoredViews(ctx)) {
    // [PROP-28] as stored: the kept dates are only read
    const sort = sortingOf(v); // R-72: one this version can't read reads as manual, so it is kept as stored
    const grouped = storedGroupField(v.group_by); // any text, a grouping this version can't use too
    const next: Record<string, unknown> = {
      filter: mapFilterFields(v.filter, rename, (s) => renameSqlKey(s, oldKey, newKey)),
      sort:
        sort.kind === 'fields'
          ? { ...sort, fields: sort.fields.map((s) => ({ ...s, field: rename(s.field) })) }
          : v.sort,
      group_by:
        grouped === undefined ? v.group_by : { ...(v.group_by as Record<string, unknown>), field: rename(grouped) }, // its order kept (ADR 212's amendment, point 10)
      chip_props: v.chip_props.map(rename),
      drop_rules: v.drop_rules.map((r) => ({ ...r, field: rename(r.field) })),
    };
    const before: Record<string, unknown> = {
      filter: v.filter,
      sort: v.sort,
      group_by: v.group_by,
      chip_props: v.chip_props,
      drop_rules: v.drop_rules,
    };
    const changed = Object.fromEntries(
      Object.entries(next)
        .filter(([k, val]) => !sameJson(val, before[k]))
        .map(([k, val]) => [k, JSON.stringify(val)]),
    );
    if (Object.keys(changed).length) await tx.update('view', v.id, changed);
  }
}

export interface PropertyEdit {
  name?: string;
  /** The full, ordered option list. Existing options keep their ids; new ones have none. */
  options?: readonly { id?: string; label: string; color?: string }[];
  showAsChip?: boolean;
  /** [PROP-17] Inherited by subtasks. */
  inherited?: boolean;
}

/** [PROP-26] Refuses an edit that removes an option live tasks hold (`optionCounts`), naming the first such option. */
async function refuseOptionsInUse(ctx: CoreContext, p: PropertyDef, options: readonly { id: string }[]): Promise<void> {
  const kept = new Set(options.map((o) => o.id));
  const removed = p.options.filter((o) => !kept.has(o.id));
  const counts = removed.length ? await optionCounts(ctx, p) : {};
  const first = removed.find((o) => (counts[o.id] ?? 0) > 0);
  if (first) throw new CoreError(optionInUseText(first.label, counts[first.id] ?? 0));
}

/** [PROP-02] Relabelling or reordering options keeps their ids, so no task value changes. An option still set on a task can't be removed. */
export async function updateProperty(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: PropId; edit: PropertyEdit },
): Promise<void> {
  const p = propertyById(schema, input.id);
  const { edit } = input;
  const values: Row & NamedRow = {}; // a name in it only as one line ([DATA-68])
  const options: SelectOptionDef[] | undefined = edit.options?.map((o) => ({
    id: o.id ?? ctx.ids(),
    label: oneLineName(o.label), // [DATA-68]
    ...(o.color ? { color: o.color } : {}),
  }));
  // [DATA-12] An option's colour kept as stored (another client's included) isn't this edit's to refuse: it checks the ones it changes (R-94).
  const storedColor = new Map(p.options.map((o) => [o.id, o.color]));
  const changed = options?.map((o) => (o.color === storedColor.get(o.id) ? { label: o.label } : o));
  const problem =
    propertyPartsProblem({
      ...(edit.name !== undefined ? { name: edit.name } : {}),
      ...(changed ? { options: changed } : {}),
    }) ?? optionLabelsProblem(options);
  if (problem) throw new CoreError(problem);
  if (edit.name !== undefined) values.name = oneLineName(edit.name); // [DATA-68]
  if (options) {
    await refuseOptionsInUse(ctx, p, options);
    values.options = JSON.stringify(options);
  }
  if (edit.showAsChip !== undefined) values.show_as_chip = edit.showAsChip ? 1 : 0;
  if (edit.inherited !== undefined) values.inherited = edit.inherited ? 1 : 0;
  await tx.update('property_def', p.id, values);
}

/**
 * Changes a property's type. Safe pairs need no confirmation ([PROP-08]); anything else needs
 * `convert: true` ([PROP-09]). Values that fail move to `orphaned` ([PROP-10]). [DATA-40] A value
 * moves between a multi-select's rows and a `task_prop` row as the type's form needs ([PROP-08]).
 */
export async function changePropertyType(
  tx: Tx,
  ctx: CoreContext,
  schema: Schema,
  input: { id: PropId; type: PropertyDef['type']; convert?: boolean | undefined },
): Promise<{ converted: number; orphaned: number }> {
  const p = propertyById(schema, input.id);
  const to = input.type;
  if (p.type === to) return { converted: 0, orphaned: 0 };
  const typeProblem = propertyTypeProblem(to);
  if (typeProblem) throw new CoreError(typeProblem);
  if (!isSafeTypeChange(p.type, to) && input.convert !== true)
    throw new CoreError(
      `Changing ${p.name} from ${typeLabel(p.type, 'hint')} to ${typeLabel(to, 'hint')} needs “convert values”.`,
    ); // R-135: the types' words
  const plans = (await storedValues(ctx, p)).map((r) => ({
    ...r,
    next: convertValue(p, to, r.value, ctx.clock.timeZone),
  }));
  const read = await readPropertyRowsTx(
    tx,
    ctx,
    p.id,
    plans.map((r) => ({ taskId: r.task, options: r.next === undefined ? [] : (optionRowsOf(to, r.next) ?? []) })),
  ); // B-88: the rows `writeInForm` will write
  for (const r of plans)
    await writeInForm(tx, ctx, { taskId: r.task, propertyId: p.id, type: to, next: r.next, original: r.value, read });
  const orphaned = plans.filter((r) => r.next === undefined).length;
  const converted = plans.length - orphaned;
  await tx.update('property_def', p.id, { type: to });
  return { converted, orphaned };
}

/**
 * One task's value written in a type's form ([DATA-40]): a multi-select's as rows, any other in its
 * `task_prop` row, with no rows left. `next` undefined means it didn't convert: `original` is set aside
 * in `orphaned` ([PROP-10]), replacing what was set aside before (the value it was set aside from had
 * been replaced too). The type change and the repair of a late value both write through it ([DATA-41]).
 */
export async function writeInForm(
  tx: Tx,
  ctx: CoreContext,
  c: {
    taskId: string;
    propertyId: PropId;
    type: PropertyDef['type'];
    next: unknown;
    original: unknown;
    read?: PropertyRows;
  },
): Promise<void> {
  const slot = { taskId: c.taskId, propertyId: c.propertyId, read: c.read };
  const rows = c.next === undefined ? null : optionRowsOf(c.type, c.next); // a value that didn't convert is set aside, below
  if (rows) return writeOptionRows(tx, ctx, { ...slot, options: rows });
  await clearOptionRows(tx, ctx, slot);
  const value = c.next === undefined || c.next === null ? null : JSON.stringify(c.next);
  await tx.upsert('task_prop', taskPropId(ctx, c.taskId, c.propertyId), {
    task_id: c.taskId,
    property_id: c.propertyId,
    value,
    ...(c.next === undefined ? { orphaned: JSON.stringify(c.original) } : {}),
    ...revived('task_prop'),
  });
}

/** [PROP-12] [PROP-16] Soft-deletes the property and clears its values. Views that use it are left for repair. */
export async function deleteProperty(tx: Tx, ctx: CoreContext, schema: Schema, input: { id: PropId }): Promise<void> {
  const p = propertyById(schema, input.id);
  const rows = await ctx.storage.query<{ id: string }>({
    sql: `SELECT id FROM task_prop WHERE property_id = ? AND ${notDeleted()}`,
    params: [p.id],
  });
  await readAheadTx(
    tx,
    ctx,
    'task_prop',
    rows.map((r) => r.id),
  ); // B-86
  for (const r of rows) await tx.update('task_prop', r.id, deleted('task_prop'));
  await deleteOptionRows(tx, ctx, p.id); // [DATA-40]
  await tx.update('property_def', p.id, deleted('property_def'));
}
