// Reading custom properties: usage, new names, values and type-change previews (docs/spec/properties.md).
// Their writes are operations (`operations/properties.ts`, ADR 077).
import { CoreError, type CoreContext } from './context';
import { notDeleted, taskIs } from './lifecycle';
import { plural, pluralForm } from './plural';
import { optionLists } from './task-options';
import { formatValue, namesUnknownOption, parseValue } from './values';
import { sqlUsesKey, viewUsesKey } from './view-fields';
import { allProperties, type PropertyDef, type Schema } from './query';
import { loadViews, type View } from './views';

/** The property with this key, flagged ones included ([PROP-22]); throws when there is none. */
export const propertyByKey = (schema: Schema, key: string) => {
  const p = allProperties(schema).find((x) => x.key === key);
  if (!p) throw new CoreError(`There’s no property "${key}".`);
  return p;
};

/** The property with this id, flagged ones included ([PROP-22]); throws when there is none. */
export const propertyById = (schema: Schema, id: string) => {
  const p = allProperties(schema).find((x) => x.id === id);
  if (!p) throw new CoreError('That property doesn’t exist.');
  return p;
};

// ---------------------------------------------------------------------------
// Which views use a property

export async function viewsUsing(ctx: CoreContext, key: string): Promise<View[]> {
  return (await loadViews(ctx)).filter((v) => viewUsesKey(v, key));
}

/** [PROP-11] What deleting a property would affect: the live tasks with a value (and per option), and the views that use it. */
export async function propertyUsage(
  ctx: CoreContext, schema: Schema, key: string,
): Promise<{ tasks: number; views: View[]; optionCounts: Record<string, number> }> {
  const values = await storedValues(ctx, propertyByKey(schema, key), { liveTasks: true });
  const optionCounts: Record<string, number> = {};
  for (const { value } of values) {
    for (const id of Array.isArray(value) ? value : [value]) if (typeof id === 'string') optionCounts[id] = (optionCounts[id] ?? 0) + 1;
  }
  return { tasks: values.length, views: await viewsUsing(ctx, key), optionCounts };
}

/** [PROP-24] A new property's key and name, `property_N` / "Property N": no property has the key and no view uses it, so creating revives nothing. */
export async function newPropertyNames(ctx: CoreContext, schema: Schema): Promise<{ key: string; name: string }> {
  const taken = new Set(allProperties(schema).map((p) => p.key));
  const views = await loadViews(ctx);
  let n = 1;
  while (taken.has(`property_${n}`) || views.some((v) => viewUsesKey(v, `property_${n}`))) n++;
  return { key: `property_${n}`, name: `Property ${n}` };
}

/** [PROP-24] The names of the views that use `key` (raw SQL included): what a property taking that key would revive (ADR 069). */
export const viewsTakingKey = async (ctx: CoreContext, key: string): Promise<string[]> => (await viewsUsing(ctx, key)).map((v) => v.name);

/** [PROP-24] What the rename step says before taking a key views use: "3 views use `estimate` and will start using this property: …". */
export const keyTakeoverText = (newKey: string, views: readonly string[]): string =>
  `${plural(views.length, 'view uses', 'views use')} \`${newKey}\` and will start using this property: ${views.join(', ')}.`;

// ---------------------------------------------------------------------------
// Stored values

/** One task's own stored value of a property (decoded). */
export interface StoredValue {
  task: string;
  value: unknown;
}

/**
 * The one reader of the values tasks hold themselves for `p`, in task id order: each task with a value
 * (in the Trash too, unless `liveTasks`). [DATA-40] A multi-select's from its live rows, else from a
 * JSON list not yet moved to rows, as `tasks_v` reads it (an empty list is no value).
 */
export async function storedValues(ctx: CoreContext, p: PropertyDef, o: { liveTasks?: boolean } = {}): Promise<StoredValue[]> {
  const live = o.liveTasks ? `AND task_id IN (SELECT id FROM task WHERE ${taskIs('live')})` : '';
  const props = (await ctx.storage.query<{ task_id: string; value: string }>({
    sql: `SELECT task_id, value FROM task_prop WHERE property_id = ? AND ${notDeleted()} AND value IS NOT NULL ${live} ORDER BY task_id`,
    params: [p.id],
  })).map((r) => ({ task: r.task_id, value: JSON.parse(r.value) as unknown }));
  if (p.type !== 'multi_select') return props;
  const lists = await optionLists(ctx, p, { where: live });
  const notMoved = props.filter((r) => !lists.has(r.task) && !(Array.isArray(r.value) && r.value.length === 0));
  return [...[...lists].map(([task, value]) => ({ task, value })), ...notMoved].sort((a, b) => (a.task < b.task ? -1 : a.task > b.task ? 1 : 0));
}

export async function optionUsers(ctx: CoreContext, p: PropertyDef, optionId: string): Promise<number> {
  return (await storedValues(ctx, p)).filter(({ value }) => (Array.isArray(value) ? value.includes(optionId) : value === optionId)).length;
}

// ---------------------------------------------------------------------------
// Type change ([PROP-08]–[PROP-10], [PROP-15])

/** [PROP-08] The type changes allowed directly, each way, and whether values are stored alike after it (Q28: a multi-select stores a list). */
const DIRECT_CHANGES: readonly { types: readonly [string, string]; storedAlike: boolean }[] = [
  { types: ['text', 'long_text'], storedAlike: true }, { types: ['select', 'multi_select'], storedAlike: false }, { types: ['number', 'duration'], storedAlike: true },
];
const directChange = (from: string, to: string) => DIRECT_CHANGES.find(({ types: [a, b] }) => (from === a && to === b) || (from === b && to === a));
export const isSafeTypeChange = (from: string, to: string) => from === to || directChange(from, to) !== undefined;
/** [PROP-08] Whether values are stored exactly as before: raw SQL reading them means the same. */
const storedAlike = (from: string, to: string) => from === to || directChange(from, to)?.storedAlike === true;

/** [DATA-12] A value naming a removed option can't be read as a type without options: it is kept aside, never as the words "Unknown option" (ADR 087). */
const losesOption = (p: PropertyDef, to: PropertyDef['type'], v: unknown) => namesUnknownOption(p, v) && !['select', 'multi_select'].includes(to);

/** How one stored value becomes a value of the new type (undefined = fails). */
export const convertValue = (p: PropertyDef, to: PropertyDef['type'], v: unknown): unknown => (losesOption(p, to, v) ? undefined : convertKnown(p, to, v));

function convertKnown(p: PropertyDef, to: PropertyDef['type'], v: unknown): unknown {
  if (p.type === to || (['text', 'long_text'].includes(p.type) && ['text', 'long_text'].includes(to))) return v;
  if (p.type === 'select' && to === 'multi_select') return [v];
  if (p.type === 'multi_select' && to === 'select') {
    const ids = v as unknown[];
    return ids.length === 0 ? null : ids.length === 1 ? ids[0] : undefined;
  }
  if (p.type === 'number' && to === 'duration') return Number.isInteger(v) && (v as number) >= 0 ? v : undefined;
  if (p.type === 'duration' && to === 'number') return v;
  return parseValue({ type: to, options: p.options }, formatValue(p, v, 'edit') as string); // [PROP-15] 'edit' is never null
}

/**
 * [PROP-09] Before converting: how many values there are and how many would fail; [PROP-08] the views
 * whose raw SQL may change meaning. Null when the type doesn't change (nothing to preview).
 */
export async function previewTypeChange(ctx: CoreContext, schema: Schema, key: string, to: PropertyDef['type']) {
  const p = propertyByKey(schema, key);
  if (p.type === to) return null;
  const rows = await storedValues(ctx, p);
  const failures = rows.filter((r) => convertValue(p, to, r.value) === undefined).length;
  // [PROP-08] [PROP-09] When the stored form changes, views whose raw SQL reads the key may change meaning (N7).
  const rawSqlViews = storedAlike(p.type, to) ? [] : (await loadViews(ctx)).filter((v) => sqlUsesKey(v, key)).map((v) => v.name);
  const rawSql = rawSqlViews.length ? `${pluralForm(rawSqlViews.length, 'This view uses', 'These views use')} \`${key}\` in raw SQL and may need checking: ${rawSqlViews.join(', ')}.` : null;
  return { type: to, values: rows.length, failures, safe: isSafeTypeChange(p.type, to), rawSql };
}
