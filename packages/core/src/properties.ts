// Reading custom properties: usage, new names, values and type-change previews (docs/spec/properties.md).
// Their writes are operations (`operations/properties.ts`, ADR 077).
import type { PropId } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { plural, pluralForm } from './plural';
import { storedValues } from './stored-values';
import { formatValue, namesUnknownOption, parseValue } from './values';
import { sqlUsesKey, viewUsesKey } from './view-fields';
import { allProperties, propertyById, type PropertyDef, type Schema } from './query';
import { loadViews, type View } from './views';
import { groupsByProperty, storedGroupField } from './grouping';

// ---------------------------------------------------------------------------
// Which views use a property

async function viewsUsing(ctx: CoreContext, key: string): Promise<View[]> {
  return (await loadViews(ctx)).filter((v) => viewUsesKey(v, key));
}

/** [PROP-11] What deleting a property would affect: the live tasks with a value (and per option), and the views that use it. */
export async function propertyUsage(
  ctx: CoreContext,
  schema: Schema,
  id: PropId,
): Promise<{ tasks: number; views: View[]; optionCounts: Record<string, number> }> {
  const p = propertyById(schema, id); // ADR 125
  const { key } = p;
  const values = await storedValues(ctx, p, { liveTasks: true });
  return { tasks: values.length, views: await viewsUsing(ctx, key), optionCounts: countsByOption(values) };
}

/** [PROP-24] A new property's key and name, `property_N` / "Property N": no property has the key and no view uses it, so creating revives nothing. */
export async function newPropertyNames(ctx: CoreContext, schema: Schema): Promise<{ key: string; name: string }> {
  const taken = new Set<string>(allProperties(schema).map((p) => p.key));
  const views = await loadViews(ctx);
  let n = 1;
  while (taken.has(`property_${n}`) || views.some((v) => viewUsesKey(v, `property_${n}`))) n++;
  return { key: `property_${n}`, name: `Property ${n}` };
}

/** [PROP-24] The names of the views that use `key` (raw SQL included): what a property taking that key would revive (ADR 069). */
export const viewsTakingKey = async (ctx: CoreContext, key: string): Promise<string[]> =>
  (await viewsUsing(ctx, key)).map((v) => v.name);

/**
 * [PROP-08] [PROP-24] A sentence that names one piece of code (a property's key) beside the person's own text (view names):
 * the parts kept apart, so the key alone is shown as code, whatever the names hold.
 */
export interface CodeSentence {
  before: string;
  code: string;
  after: string;
}

/** [PROP-24] What the rename step says before taking a key views use: "3 views use `estimate` and will start using this property: …". */
export const keyTakeoverText = (newKey: string, views: readonly string[]): CodeSentence => ({
  before: `${plural(views.length, 'view uses', 'views use')} `,
  code: newKey,
  after: ` and will start using this property: ${views.join(', ')}.`,
});

// ---------------------------------------------------------------------------
// Who uses an option (values read by `storedValues`, `stored-values.ts`)

/** [PROP-26] Why an option tasks hold can't be removed: "“P1” is set on 3 tasks; change those first." The refusal, and the disabled ×'s reason. */
export const optionInUseText = (label: string, users: number): string =>
  `“${label}” is set on ${plural(users, 'task', 'tasks')}; change those first.`;

/** How many of the tasks whose values these are hold each option, by its id. */
function countsByOption(values: readonly { value: unknown }[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const { value } of values)
    for (const id of Array.isArray(value) ? value : [value])
      if (typeof id === 'string') counts[id] = (counts[id] ?? 0) + 1;
  return counts;
}

/**
 * [PROP-26] How many live tasks hold each option of `p`: what the Settings row counts, its × says, and the refusal reads.
 * A task in the Trash holds none (the owner, 2026-11-23): restored, its value is an option the property no longer has
 * ([DATA-12]), as when another device removed it.
 */
export const optionCounts = async (ctx: CoreContext, p: PropertyDef): Promise<Record<string, number>> =>
  countsByOption(await storedValues(ctx, p, { liveTasks: true }));

// ---------------------------------------------------------------------------
// Type change ([PROP-08]–[PROP-10], [PROP-15])

/** [PROP-08] The type changes allowed directly, each way, and whether values are stored alike after it (Q28: a multi-select stores a list). */
const DIRECT_CHANGES: readonly { types: readonly [string, string]; storedAlike: boolean }[] = [
  { types: ['text', 'long_text'], storedAlike: true },
  { types: ['select', 'multi_select'], storedAlike: false },
  { types: ['number', 'duration'], storedAlike: true },
];
const directChange = (from: string, to: string) =>
  DIRECT_CHANGES.find(({ types: [a, b] }) => (from === a && to === b) || (from === b && to === a));
export const isSafeTypeChange = (from: string, to: string) => from === to || directChange(from, to) !== undefined;
/** [PROP-08] Whether values are stored exactly as before: raw SQL reading them means the same. */
const storedAlike = (from: string, to: string) => from === to || directChange(from, to)?.storedAlike === true;

/** [DATA-12] A value naming a removed option can't be read as a type without options: it is kept aside, never as the words "Unknown option" (ADR 087). */
const losesOption = (p: PropertyDef, to: PropertyDef['type'], v: unknown) =>
  namesUnknownOption(p, v) && !['select', 'multi_select'].includes(to);

/** How one stored value becomes a value of the new type (undefined = fails). */
export const convertValue = (p: PropertyDef, to: PropertyDef['type'], v: unknown, zone: string): unknown =>
  losesOption(p, to, v) ? undefined : convertKnown(p, to, v, zone);

/** `zone`: the clock's, in which a date with a time is read ([PROP-15], [PROP-27]). */
function convertKnown(p: PropertyDef, to: PropertyDef['type'], v: unknown, zone: string): unknown {
  if (p.type === to || (['text', 'long_text'].includes(p.type) && ['text', 'long_text'].includes(to))) return v;
  if (p.type === 'select' && to === 'multi_select') return [v];
  if (p.type === 'multi_select' && to === 'select') {
    const ids = v as unknown[];
    return ids.length === 0 ? null : ids.length === 1 ? ids[0] : undefined;
  }
  if (p.type === 'number' && to === 'duration') return Number.isInteger(v) && (v as number) >= 0 ? v : undefined;
  if (p.type === 'duration' && to === 'number') return v;
  return parseValue({ type: to, options: p.options }, formatValue(p, v, 'edit') as string, zone); // [PROP-15] 'edit' is never null
}

/**
 * [PROP-09] Before converting: how many values there are and how many would fail; [PROP-08] the views
 * whose raw SQL may change meaning. Null when the type doesn't change (nothing to preview).
 */
export async function previewTypeChange(ctx: CoreContext, schema: Schema, id: PropId, to: PropertyDef['type']) {
  const p = propertyById(schema, id); // ADR 125
  const { key } = p;
  if (p.type === to) return null;
  const rows = await storedValues(ctx, p);
  const failures = rows.filter((r) => convertValue(p, to, r.value, ctx.clock.timeZone) === undefined).length;
  // [PROP-08] [PROP-09] When the stored form changes, views whose raw SQL reads the key may change meaning (N7).
  const rawSqlViews = storedAlike(p.type, to)
    ? []
    : (await loadViews(ctx)).filter((v) => sqlUsesKey(v, key)).map((v) => v.name);
  const rawSql: CodeSentence | null = rawSqlViews.length
    ? {
        before: `${pluralForm(rawSqlViews.length, 'This view uses', 'These views use')} `,
        code: key,
        after: ` in raw SQL and may need checking: ${rawSqlViews.join(', ')}.`,
      }
    : null;
  // [VIEW-18] ADR 212: a property that stops being a choice can't group a view: those grouped by it will need repair
  const groupedViews =
    !groupsByProperty(p) || groupsByProperty({ type: to })
      ? [] // review N2 of 7828c1a: only one that can group now and won't
      : (await loadViews(ctx)).filter((v) => storedGroupField(v.group_by) === key).map((v) => v.name);
  const grouped: CodeSentence | null = groupedViews.length
    ? {
        before: `${pluralForm(groupedViews.length, 'This view is', 'These views are')} grouped by `,
        code: key,
        after: ` and will need repair: ${groupedViews.join(', ')}.`,
      }
    : null;
  return { type: to, values: rows.length, failures, safe: isSafeTypeChange(p.type, to), rawSql, grouped };
}
