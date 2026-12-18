// View editor helpers: the SQL tab's text ([UI-41]) and drop/add rules as editable rows ([UI-21]).
import {
  BUILTIN_FIELDS,
  compileFilter,
  findOption,
  isDateField,
  parseFilter,
  normalizeTag,
  scanSql,
  DATE_FIELDS,
  findField,
  formatNumber,
  isFixedWordsType,
  isMultiValue,
  propertyField,
  formatConditionValue,
  quoteLiteral,
  readConditionValue,
  SORT_FIELDS,
  validateFilter,
  type Change,
  type CompileContext,
  type CompiledSql,
  type FieldInfo,
  type Filter,
  type Literal,
  type RelDate,
  type SchemaContext,
} from '@cinnabar/filter';
import {
  choiceProperty,
  fieldValueText,
  findPropertyByKey,
  fullGroupOrder,
  groupLabel,
  groupsByProperty,
  NO_VALUE_GROUP,
  notAnOption,
  notAValueNote,
  parseValue,
  ruleActions,
  ruleProblem,
  type DropAction,
  type DropRule,
  type GroupBy,
} from '@cinnabar/core';

/** Compiled SQL with its parameters written in, for reading (and editing into a raw fragment). */
export function sqlText(c: CompiledSql): string {
  let i = 0;
  const literal = (v: unknown) =>
    typeof v === 'number' ? formatNumber(v) : v === null || v === undefined ? 'NULL' : quoteLiteral(String(v));
  return scanSql(c.sql)
    .map((t) => (t.kind === 'param' && t.text === '?' ? literal(c.params[i++]) : t.text))
    .join('');
}

/**
 * [UI-41] The Text tab's SQL for a filter: compiled, its parameters written in. A filter that doesn't read
 * (a view that needs repair, ADR 098) gives its problem in the validator's words, never an exception's.
 */
export function filterSql(filter: Filter, ctx: CompileContext): string {
  const issue = validateFilter(filter, ctx)[0];
  return issue ? issue.message : sqlText(compileFilter(filter, ctx));
}

export interface RuleRow {
  field: string;
  action: DropAction;
  /** As typed: "today", "end of week", "2026-10-01", "P2", "work". */
  value: string;
}

/** A field as people read it: a built-in's label, a property's name (ADR 068, [UI-21]). */
export const fieldLabel = (ctx: SchemaContext, name: string) => findField(ctx, name)?.label ?? name;

const named = (fields: readonly FieldInfo[]) => fields.map((f) => ({ name: f.name, label: f.label }));

/** [UI-21] The builder's fields: every built-in a filter's text can name (item 1y (f)), then every property by name. */
export const filterFields = (ctx: SchemaContext) => named([...BUILTIN_FIELDS, ...ctx.properties.map(propertyField)]);

/** [UI-21] The fields a view sorts by: the dates, then a few others, then every property by name. */
export const sortableFields = (ctx: SchemaContext) => named([...SORT_FIELDS, ...ctx.properties.map(propertyField)]);

/** A choice property's value in the grouping picker: its key, marked so no key can read as a date's or `root` ([VIEW-18], ADR 212). */
const PROPERTY_OPTION = 'property:';

/** [UI-21] What a view groups by: nothing, top-level tasks, a built-in date (Q11), or a choice property (ADR 212), by its name. */
export const groupOptions = (ctx: SchemaContext): { value: string; label: string }[] => [
  { value: '', label: 'None' },
  { value: 'root', label: groupLabel({ by: 'root' }, ctx) },
  ...DATE_FIELDS.map((field) => ({ value: field, label: groupLabel({ by: 'field', field }, ctx) })),
  ...ctx.properties
    .filter(groupsByProperty)
    .map((p) => ({ value: `${PROPERTY_OPTION}${p.key}`, label: groupLabel({ by: 'field', field: p.key }, ctx) })),
];
/** The grouping picker's value for a grouping, and back ([VIEW-18]). */
export const groupOption = (g: GroupBy): string =>
  g === null ? '' : g.by === 'root' ? 'root' : isDateField(g.field) ? g.field : `${PROPERTY_OPTION}${g.field}`;
/**
 * [UI-21] [VIEW-18] ADR 212's amendment, point 10: the grouping's two order choices and what each is set to: the direction,
 * in the grouping's own words ("Earliest first", or a property's "P1 first"), and where "No value" goes (each default as
 * core reads it, `groupOrderOf`). None for no grouping or top-level task.
 */
export function groupOrderChoices(g: GroupBy, ctx: SchemaContext) {
  if (g === null || g.by !== 'field') return null;
  const date = isDateField(g.field);
  const options = date ? [] : (findPropertyByKey(ctx, g.field, { flagged: false })?.options ?? []);
  const [first, last] = [options[0]?.label, options.at(-1)?.label];
  // a property with no options yet (grouped, it draws only "No value"): its order in plain words
  const dirs = date
    ? ['Earliest first', 'Latest first']
    : first !== undefined && last !== undefined
      ? [`${first} first`, `${last} first`]
      : ['In option order', 'Reversed'];
  return {
    ...fullGroupOrder(date ? 'date' : 'property', g), // core's defaults
    dirs: [
      { value: 'asc', label: dirs[0] },
      { value: 'desc', label: dirs[1] },
    ] as const,
    empties: [
      { value: 'first', label: `${NO_VALUE_GROUP} first` },
      { value: 'last', label: `${NO_VALUE_GROUP} last` },
    ] as const,
    /** The empties' select's label: the group it places. */
    emptyLabel: NO_VALUE_GROUP,
  };
}

export function groupingOfOption(value: string, ctx: SchemaContext): GroupBy {
  if (value === 'root') return { by: 'root' };
  const field = DATE_FIELDS.find((f) => f === value);
  if (field) return { by: 'field', field };
  const p = value.startsWith(PROPERTY_OPTION) ? choiceProperty(ctx, value.slice(PROPERTY_OPTION.length)) : undefined;
  return p ? { by: 'field', field: p.key } : null;
}

/** A stored rule value as the editor shows it. */
function ruleValueText(ctx: SchemaContext, r: DropRule): string {
  const v = r.value;
  if (v === undefined) return '';
  if (typeof v === 'object') return formatConditionValue({ field: r.field, op: 'eq', value: v }, ctx); // ADR 119: filter writes a relative date
  return fieldValueText(ctx, r.field, v) ?? '?'; // [UI-13] [PROP-21] the one writer; a field that's gone, "?" (ADR 098)
}

export type RuleParse = { ok: true; rule: DropRule } | { ok: false; error: string };

/** What an empty value box says, in a rule or a builder condition. */
export const ENTER_A_VALUE = 'Enter a value.';

/** The typed rule, or why core won't store it ([DROP-06], ADR 076: core decides what a rule may be). */
function checked(ctx: SchemaContext, rule: DropRule): RuleParse {
  const problem = ruleProblem(ctx, rule);
  return problem ? { ok: false, error: problem } : { ok: true, rule };
}

/** An editor row as a stored rule, or why it can't be one. The editor reads the text; core checks the rule. */
export function ruleFromRow(ctx: SchemaContext, row: RuleRow): RuleParse {
  const f = findField(ctx, row.field);
  if (!f) return checked(ctx, { field: row.field, action: row.action });
  if (row.action === 'clear' || !ruleActions(f.type).includes(row.action))
    return checked(ctx, { field: f.name, action: row.action });
  const text = row.value.trim().replace(isMultiValue(f.type) ? /^#/ : /(?!)/, '');
  if (!text) return { ok: false, error: ENTER_A_VALUE };
  const rule = (value: Literal | { rel: RelDate }): RuleParse =>
    checked(ctx, { field: f.name, action: row.action, value });
  if (f.type === 'date' || isFixedWordsType(f.type)) {
    // ADR 119: read as filter reads a date or a fixed word, a status or a kind (its validator refuses 2026-02-31, R-02). Text
    // it refuses goes to core's own check of a rule's value, whose words name the field by its label (Q71). A span reads as a
    // filter's value after `=` ([FILT-27]) and reaches core's check too, which refuses it: a rule sets one date, so a range is no date.
    const read = readConditionValue(ctx, f.name, 'eq', text);
    return read.ok
      ? rule(read.condition.value as Literal | { rel: RelDate }) // a span among them: `ruleProblem` refuses it
      : checked(ctx, { field: f.name, action: row.action, value: text });
  }
  switch (f.type) {
    case 'select':
    case 'multi_select': {
      const opt = findOption(f.property?.options ?? [], text); // one option per rule, found as everywhere ([PROP-20])
      return opt ? rule(opt.id) : { ok: false, error: notAnOption(text, f.label) }; // Q71: the property by its name
    }
    case 'number':
    case 'duration':
    case 'boolean': {
      const v = parseValue(f, text) as Literal | undefined; // [PROP-20] [PROP-21] the one reader
      return v === undefined ? { ok: false, error: notAValueNote(f.type) } : rule(v); // Q71: the reader's own words
    }
    case 'tags':
      return rule(normalizeTag(text)); // [DATA-08]
    default:
      return rule(text);
  }
}

/** Why filter text doesn't read, for the Text tab; null when it does. A view that needs repair opens with such text (ADR 098). */
export function filterTextProblem(text: string, ctx: SchemaContext): string | null {
  const r = parseFilter(text, ctx);
  return r.ok ? null : r.error.message;
}

export const ruleRow = (ctx: SchemaContext, r: DropRule): RuleRow => ({
  field: r.field,
  action: r.action,
  value: ruleValueText(ctx, r),
});

/** An inferred change in the editor's words (Do date · set to · 2026-09-27). */
export function changeRow(ctx: SchemaContext, c: Change): RuleRow {
  if (c.action === 'clear') return { field: c.field, action: 'clear', value: '' };
  return {
    field: c.field,
    action: c.action,
    value: ruleValueText(ctx, { field: c.field, action: c.action, value: c.value }),
  };
}
