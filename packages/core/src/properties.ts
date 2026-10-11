// Managing custom properties: rename, edit options, change type, delete (docs/spec/properties.md).
import { isIsoDate, keyProblem, renameSqlKey } from '@cinnabar/filter';
import { parseDuration } from './dates';
import { CoreError, type CoreContext } from './context';
import { plural, pluralForm } from './plural';
import { mapFilterFields, sqlUsesKey, viewUsesKey } from './view-fields';
import { allProperties, type PropertyDef, type Schema, type SelectOptionDef } from './query';
import type { Tx } from './tx';
import { loadViews, type View } from './views';

const find = (schema: Schema, key: string) => {
  const p = allProperties(schema).find((x) => x.key === key);
  if (!p) throw new CoreError(`There’s no property "${key}".`);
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
  const p = find(schema, key);
  const values = await ctx.storage.query<{ value: string }>({
    sql: `SELECT tp.value FROM task_prop tp JOIN task t ON t.id = tp.task_id
          WHERE tp.property_id = ? AND tp.isDeleted IS NOT 1 AND tp.value IS NOT NULL AND t.isDeleted IS NOT 1`,
    params: [p.id],
  });
  const optionCounts: Record<string, number> = {};
  for (const r of values) {
    const v = JSON.parse(r.value) as unknown;
    for (const id of Array.isArray(v) ? v : [v]) if (typeof id === 'string') optionCounts[id] = (optionCounts[id] ?? 0) + 1;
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
// Rename ([PROP-05]–[PROP-07])

/**
 * Renames a property's key and rewrites every view that refers to it, in one transaction.
 * Stored values are untouched: they reference the property's id ([DATA-22]).
 */
export async function renamePropertyKeyTx(tx: Tx, ctx: CoreContext, schema: Schema, oldKey: string, newKey: string): Promise<void> {
  const p = find(schema, oldKey);
  if (newKey === oldKey) return;
  const problem = keyProblem(newKey);
  if (problem) throw new CoreError(`“${newKey}” can’t be a property key. ${problem}`);
  if (allProperties(schema).some((x) => x.key === newKey)) throw new CoreError(`A property with key "${newKey}" already exists.`);
  await tx.update('property_def', p.id, { key: newKey });
  const rename = (field: string) => (field === oldKey ? newKey : field);
  for (const v of await viewsUsing(ctx, oldKey)) {
    const next: Record<string, string> = {
      filter: JSON.stringify(mapFilterFields(v.filter, rename, (s) => renameSqlKey(s, oldKey, newKey))),
      sort: JSON.stringify(v.sort.kind === 'fields' ? { kind: 'fields', fields: v.sort.fields.map((s) => ({ ...s, field: rename(s.field) })) } : v.sort),
      group_by: JSON.stringify(v.group_by?.by === 'field' ? { by: 'field', field: rename(v.group_by.field) } : v.group_by),
      chip_props: JSON.stringify(v.chip_props.map(rename)),
      drop_rules: JSON.stringify(v.drop_rules.map((r) => ({ ...r, field: rename(r.field) }))),
    };
    // §4 rule 1: only the columns the rename changes.
    const before: Record<string, string> = {
      filter: JSON.stringify(v.filter), sort: JSON.stringify(v.sort), group_by: JSON.stringify(v.group_by),
      chip_props: JSON.stringify(v.chip_props), drop_rules: JSON.stringify(v.drop_rules),
    };
    const changed = Object.fromEntries(Object.entries(next).filter(([k, val]) => val !== before[k]));
    if (Object.keys(changed).length) await tx.update('view', v.id, changed);
  }
}

// ---------------------------------------------------------------------------
// Name, options, chip flag

export interface PropertyEdit {
  name?: string;
  /** The full, ordered option list. Existing options keep their ids; new ones have none. */
  options?: readonly { id?: string; label: string; color?: string }[];
  showAsChip?: boolean;
  /** [PROP-17] Inherited by subtasks. */
  inherited?: boolean;
}

/** [PROP-02] Relabelling or reordering options keeps their ids, so no task value changes. */
export async function updatePropertyTx(tx: Tx, ctx: CoreContext, schema: Schema, key: string, edit: PropertyEdit): Promise<void> {
  const p = find(schema, key);
  const values: Record<string, string | number> = {};
  if (edit.name !== undefined) {
    if (!edit.name.trim()) throw new CoreError('A property needs a name.');
    values.name = edit.name.trim();
  }
  if (edit.options) {
    const options: SelectOptionDef[] = edit.options.map((o) => ({ id: o.id ?? ctx.ids(), label: o.label.trim(), ...(o.color ? { color: o.color } : {}) }));
    if (options.some((o) => !o.label)) throw new CoreError('Every option needs a label.');
    const kept = new Set(options.map((o) => o.id));
    for (const removed of p.options.filter((o) => !kept.has(o.id))) {
      const users = await optionUsers(ctx, p, removed.id);
      if (users > 0) throw new CoreError(`“${removed.label}” is set on ${plural(users, 'task', 'tasks')}; change those first.`);
    }
    values.options = JSON.stringify(options);
  }
  if (edit.showAsChip !== undefined) values.show_as_chip = edit.showAsChip ? 1 : 0;
  if (edit.inherited !== undefined) values.inherited = edit.inherited ? 1 : 0;
  await tx.update('property_def', p.id, values);
}

async function propertyValues(ctx: CoreContext, p: PropertyDef) {
  return ctx.storage.query<{ id: string; value: string | null }>({
    sql: 'SELECT id, value FROM task_prop WHERE property_id = ? AND isDeleted IS NOT 1 AND value IS NOT NULL',
    params: [p.id],
  });
}

async function optionUsers(ctx: CoreContext, p: PropertyDef, optionId: string): Promise<number> {
  return (await propertyValues(ctx, p)).filter((r) => {
    const v = JSON.parse(r.value as string) as unknown;
    return Array.isArray(v) ? v.includes(optionId) : v === optionId;
  }).length;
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

const formatMinutes = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}` : `${m}m`);

/** A value as text (what the user sees). */
export function valueToText(p: PropertyDef, v: unknown): string {
  const label = (id: unknown) => p.options.find((o) => o.id === id)?.label ?? String(id);
  switch (p.type) {
    case 'select': return label(v);
    case 'multi_select': return (v as unknown[]).map(label).join(', ');
    case 'duration': return formatMinutes(Number(v));
    case 'boolean': return v ? 'true' : 'false';
    default: return String(v);
  }
}

/** Parses text as a value of `type`; undefined when it doesn't parse. */
export function valueFromText(type: PropertyDef['type'], options: readonly SelectOptionDef[], text: string): unknown {
  const t = text.trim();
  const option = (s: string) => options.find((o) => o.label.toLowerCase() === s.trim().toLowerCase())?.id;
  switch (type) {
    case 'text':
    case 'long_text':
    case 'url':
      return t;
    case 'number': {
      const n = Number(t);
      return t !== '' && Number.isFinite(n) ? n : undefined;
    }
    case 'duration':
      return parseDuration(t); // [PROP-20]
    case 'date':
      return isIsoDate(t) ? t : undefined;
    case 'boolean':
      return ['true', 'yes'].includes(t.toLowerCase()) ? true : ['false', 'no'].includes(t.toLowerCase()) ? false : undefined;
    case 'select':
      return option(t);
    case 'multi_select': {
      const ids = t.split(',').filter((s) => s.trim()).map(option);
      return ids.every(Boolean) ? ids : undefined;
    }
  }
}

/** How one stored value becomes a value of the new type (undefined = fails). */
function convert(p: PropertyDef, to: PropertyDef['type'], v: unknown): unknown {
  if (p.type === to || (['text', 'long_text'].includes(p.type) && ['text', 'long_text'].includes(to))) return v;
  if (p.type === 'select' && to === 'multi_select') return [v];
  if (p.type === 'multi_select' && to === 'select') {
    const ids = v as unknown[];
    return ids.length === 0 ? null : ids.length === 1 ? ids[0] : undefined;
  }
  if (p.type === 'number' && to === 'duration') return Number.isInteger(v) && (v as number) >= 0 ? v : undefined;
  if (p.type === 'duration' && to === 'number') return v;
  return valueFromText(to, p.options, valueToText(p, v)); // [PROP-15]
}

/**
 * [PROP-09] Before converting: how many values there are and how many would fail; [PROP-08] the views
 * whose raw SQL may change meaning. Null when the type doesn't change (nothing to preview).
 */
export async function previewTypeChange(ctx: CoreContext, schema: Schema, key: string, to: PropertyDef['type']) {
  const p = find(schema, key);
  if (p.type === to) return null;
  const rows = await propertyValues(ctx, p);
  const failures = rows.filter((r) => convert(p, to, JSON.parse(r.value as string)) === undefined).length;
  // [PROP-08] [PROP-09] When the stored form changes, views whose raw SQL reads the key may change meaning (N7).
  const rawSqlViews = storedAlike(p.type, to) ? [] : (await loadViews(ctx)).filter((v) => sqlUsesKey(v, key)).map((v) => v.name);
  const rawSql = rawSqlViews.length ? `${pluralForm(rawSqlViews.length, 'This view uses', 'These views use')} \`${key}\` in raw SQL and may need checking: ${rawSqlViews.join(', ')}.` : null;
  return { type: to, values: rows.length, failures, safe: isSafeTypeChange(p.type, to), rawSql };
}

/**
 * Changes a property's type. Safe pairs need no confirmation ([PROP-08]); anything else needs
 * `convert: true` ([PROP-09]). Values that fail move to `orphaned` ([PROP-10]).
 */
export async function changePropertyTypeTx(
  tx: Tx, ctx: CoreContext, schema: Schema, key: string, to: PropertyDef['type'], o: { convert?: boolean } = {},
): Promise<{ converted: number; orphaned: number }> {
  const p = find(schema, key);
  if (p.type === to) return { converted: 0, orphaned: 0 };
  if (!isSafeTypeChange(p.type, to) && !o.convert) throw new CoreError(`Changing ${p.name} from ${p.type} to ${to} needs “convert values”.`);
  let converted = 0;
  let orphaned = 0;
  for (const r of await propertyValues(ctx, p)) {
    const next = convert(p, to, JSON.parse(r.value as string));
    if (next === undefined) {
      orphaned++;
      await tx.update('task_prop', r.id, { value: null, orphaned: r.value });
    } else {
      converted++;
      await tx.update('task_prop', r.id, { value: next === null ? null : JSON.stringify(next) });
    }
  }
  await tx.update('property_def', p.id, { type: to });
  return { converted, orphaned };
}

// ---------------------------------------------------------------------------
// Delete ([PROP-12], [PROP-16])

/** Soft-deletes the property and clears its values. Views that use it are left for repair. */
export async function deletePropertyTx(tx: Tx, ctx: CoreContext, schema: Schema, key: string): Promise<void> {
  const p = find(schema, key);
  const rows = await ctx.storage.query<{ id: string }>({ sql: 'SELECT id FROM task_prop WHERE property_id = ? AND isDeleted IS NOT 1', params: [p.id] });
  for (const r of rows) await tx.update('task_prop', r.id, { isDeleted: 1 });
  await tx.update('property_def', p.id, { isDeleted: 1 });
}
