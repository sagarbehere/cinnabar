// AST → canonical text ([FILT-05], [FILT-06]). parse(format(ast)) returns the same (normalized) AST.
import {
  isAll,
  isAny,
  isCondition,
  isDateRange,
  isNot,
  isRelNow,
  isRelRange,
  isRelValue,
  isSql,
  isUnder,
  normalize,
  type Condition,
  type DateRange,
  type Filter,
  type Literal,
  type Op,
  type RelDate,
  type RelNow,
  type RangeEnd,
  type RelRange,
  type Value,
  type WeekdayDate,
} from './ast';
import { isIsoDate, SHORT_WEEKDAY_NAMES } from './dates';
import { parse as peggyParse, SyntaxError as PeggySyntaxError } from './generated/parser';
import { formatDuration } from './durations';
import { foldCase, formatNumber, formatYesNo, isTagWord } from './literals';
import { findField, isTextType, KEYWORDS, STATUS_VALUES, type FieldInfo, type SchemaContext } from './fields';

/** `symbols`: the pill's look ([VIEW-04], ADR 119): ` · ` for `&`, `≤ ≥ ≠`, token by token, so a quoted string is never touched. */
export interface FormatOptions {
  symbols?: boolean;
}

export function formatFilter(filter: Filter, ctx: SchemaContext, options: FormatOptions = {}): string {
  const f = normalize(filter);
  return isAll(f) && f.all.length === 0 ? '' : fmt(f, 0, { ...ctx, symbols: options.symbols ?? false });
}

type Ctx = SchemaContext & { symbols: boolean };

// Binding strength: any (|) = 1, all (&) = 2, everything else = 3.
const level = (f: Filter) => (isAny(f) ? 1 : isAll(f) ? 2 : 3);

function fmt(f: Filter, minLevel: number, ctx: Ctx): string {
  let text: string;
  if (isAll(f)) {
    if (f.all.length === 0) return '()';
    text = f.all.map((c) => fmt(c, 2.5, ctx)).join(ctx.symbols ? ' · ' : ' & ');
  } else if (isAny(f)) {
    text = f.any.map((c) => fmt(c, 1.5, ctx)).join(' | ');
  } else if (isNot(f)) {
    text = `!${fmt(f.not, 3, ctx)}`;
  } else if (isUnder(f)) {
    text = `${f.includeSelf ? 'under_or_self' : 'under'}:${taskRef(f.under, ctx)}`;
  } else if (isSql(f)) {
    text = `sql:${quote(f.sql)}`;
  } else if (isCondition(f)) {
    text = condition(f, ctx);
  } else {
    throw new Error(`Unknown filter node ${JSON.stringify(f)}`);
  }
  return level(f) < minLevel ? `(${text})` : text;
}

function taskRef(id: string, ctx: SchemaContext): string {
  const title = ctx.tasks?.titleOf(id);
  const ids = title === undefined ? [] : (ctx.tasks?.idsByTitle(title) ?? []);
  return title !== undefined && ids.length === 1 && ids[0] === id ? quote(title) : `id:${quote(id)}`;
}

function condition(c: Condition, ctx: Ctx): string {
  const field = findField(ctx, c.field);
  // ADR 098: a field the schema doesn't have (a deleted property, a stored view needing repair) is
  // written by its stored name, its value as "?": the text doesn't read until it is fixed.
  if (!field) return written(c, c.field, () => '?', ctx.symbols);
  if (field.type === 'status' && c.op === 'eq' && typeof c.value === 'string') return c.value;
  if (field.type === 'boolean' && c.op === 'eq' && c.value === true) return field.alias; // [FILT-21]
  // [FILT-28] a tag with `*` in it is written by its field: `#work*` is refused as a wildcard that isn't one
  if (
    field.type === 'tags' &&
    c.op === 'contains' &&
    typeof c.value === 'string' &&
    isTagWord(c.value) &&
    !c.value.includes('*')
  )
    return `#${c.value}`;
  return written(c, field.alias, () => value(c.value, field), ctx.symbols);
}

/** The operators written between a name and its value: as typed, and the pill's symbols (ADR 119). */
const OP_WORDS: Record<Exclude<Op, 'is_empty' | 'not_empty' | 'within'>, readonly [string, string]> = {
  eq: ['=', '='],
  neq: ['!=', '≠'],
  lt: ['<', '<'],
  lte: ['<=', '≤'],
  gt: ['>', '>'],
  gte: ['>=', '≥'],
  in: ['in', 'in'],
  nin: ['not in', 'not in'],
  contains: ['contains', 'contains'],
  has_any: ['has_any', 'has_any'],
  has_all: ['has_all', 'has_all'],
  has_none: ['has_none', 'has_none'],
};

/** A condition as text: `name`, the operator, and the value `val` writes. */
function written(c: Condition, name: string, val: () => string, symbols: boolean): string {
  const { op } = c;
  if (op === 'is_empty') return `no ${name}`;
  if (op === 'not_empty') return `has ${name}`;
  if (op === 'within') {
    const rel = isRelValue(c.value) ? (c.value.rel as RelRange) : null;
    if (!rel) throw new Error('"within" needs a range');
    return typeof rel === 'string' || isDateRange(rel) ? `${name} in ${spanText(rel)}` : `${name} within ${range(rel)}`;
  }
  return `${name} ${OP_WORDS[op][symbols ? 1 : 0]} ${val()}`;
}

function value(v: Value | undefined, field: FieldInfo): string {
  if (v === undefined) throw new Error(`Missing value for ${field.alias}`);
  if (Array.isArray(v)) return `[${v.map((x) => literal(x, field)).join(', ')}]`;
  if (isRelValue(v)) return isRelNow(v.rel) ? relNow(v.rel) : isRelRange(v.rel) ? spanText(v.rel) : relDate(v.rel);
  return literal(v, field);
}

function literal(v: Literal, field: FieldInfo): string {
  if (typeof v === 'boolean') return formatYesNo(v); // [PROP-21]
  if (typeof v === 'number') return field.type === 'duration' ? formatDuration(v) : formatNumber(v);
  if (field.type === 'select' || field.type === 'multi_select') {
    const label = optionLabel(v, field);
    return label === null ? `id:${quote(v)}` : word(label);
  }
  if (field.type === 'date' || field.type === 'timestamp' || field.type === 'time') return v;
  if (field.type === 'status' && (STATUS_VALUES as readonly string[]).includes(v)) return v; // `status != done`, as typed (item 1y (g))
  return word(v);
}

/**
 * ADR 119: a condition's value as the view editor's box shows it, never quoted but a list item that
 * would not read back alone (a comma in it, a quote first, spaces at either end); `readConditionValue`
 * reads it back. Empty for `is empty` and `is set`, and for a field the schema doesn't have.
 */
export function formatConditionValue(c: Condition, ctx: SchemaContext): string {
  const field = findField(ctx, c.field);
  if (!field || c.value === undefined || c.op === 'is_empty' || c.op === 'not_empty') return '';
  if (isRelValue(c.value)) {
    const { rel } = c.value;
    if (isRelNow(rel)) return relNow(rel);
    return isRelRange(rel) ? spanText(rel) : relDate(rel);
  }
  if (Array.isArray(c.value)) return formatBoxList(c.value.map((v) => boxLiteral(v, field)));
  return boxLiteral(c.value, field);
}

function boxLiteral(v: Literal, field: FieldInfo): string {
  if (typeof v !== 'string') return literal(v, field);
  if (isTextType(field.type) || field.type === 'tags' || field.type === 'status') return v; // as stored
  if (field.type !== 'select' && field.type !== 'multi_select') return literal(v, field);
  const label = optionLabel(v, field);
  return label === null || label.startsWith('id:') ? `id:${quote(v)}` : label;
}

/** An option's label, when it names that option alone (no other has it, in any case); null otherwise. */
function optionLabel(id: Literal, field: FieldInfo): string | null {
  const options = field.property?.options ?? [];
  const option = options.find((o) => o.id === id);
  if (!option?.label) return null;
  return options.filter((o) => foldCase(o.label) === foldCase(option.label)).length === 1 ? option.label : null;
}

/** [UI-20] [PROP-20] A list as a box holds it: its items separated by commas, each quoted only where it wouldn't read back alone; `readBoxList` reads it. */
export const formatBoxList = (items: readonly string[]): string => items.map(boxItem).join(', ');

const boxItem = (text: string) =>
  text === '' || text.includes(',') || text.startsWith('"') || text.trim() !== text ? quote(text) : text;

/** [FILT-26] ADR 221 P2: a named date or span written with spaces (`start of week`, `this week`), however it was stored. */
const namedWords = (name: string): string => name.replace(/_/g, ' ');

/** "today+3d", "today-2w": a signed whole number of a unit from today. */
const offsetText = (n: number, unit: string) => `today${n < 0 ? '-' : '+'}${Math.abs(n)}${unit}`;

/** [FILT-26] A day's name as written: `fri`, `next fri`, `last fri`. */
const dayText = (rel: WeekdayDate) => {
  const day = (SHORT_WEEKDAY_NAMES[rel.weekday - 1] as string).toLowerCase();
  return rel.which === 'coming' ? day : rel.which === 'next_week' ? `next ${day}` : `last ${day}`;
};

const relDate = (rel: RelDate) =>
  typeof rel === 'string'
    ? namedWords(rel)
    : 'offsetDays' in rel
      ? offsetText(rel.offsetDays, 'd')
      : 'offset' in rel
        ? offsetText(rel.offset, rel.unit)
        : dayText(rel);

/** [FILT-26] A range's end: a date as written, or a relative date's words. */
const endText = (e: RangeEnd) => (typeof e === 'string' && isIsoDate(e) ? e : relDate(e as RelDate));

/** [FILT-26] [FILT-27] A span as written wherever it stands: `this week`, `next 7d`, `2026-10-01..fri`. */
const spanText = (rel: RelRange): string =>
  typeof rel === 'string'
    ? namedWords(rel)
    : isDateRange(rel)
      ? `${endText(rel.from)}..${endText(rel.to)}`
      : range(rel);

const range = (rel: Exclude<RelRange, string | DateRange>) =>
  'nextDays' in rel
    ? `next ${rel.nextDays}d`
    : 'pastDays' in rel
      ? `past ${rel.pastDays}d`
      : 'next' in rel
        ? `next ${rel.next}${rel.unit}`
        : 'past' in rel
          ? `past ${rel.past}${rel.unit}`
          : 'nextHours' in rel
            ? `next ${rel.nextHours}h`
            : `past ${rel.pastHours}h`;

/** [FILT-22] `now`, `now+3h`, `now-90m`: hours when they are whole. */
const relNow = (rel: RelNow) => {
  if (rel === 'now') return 'now';
  const m = Math.abs(rel.nowMinutes);
  return `now${rel.nowMinutes < 0 ? '-' : '+'}${m % 60 === 0 ? `${m / 60}h` : `${m}m`}`;
};

const WORD_RE = /^[^ \t\r\n()&|!#,[\]"=<>≤≥≠]+$/;
const LOOKS_SPECIAL = /^(-?\d|today[+-]|now[+-]|id:|')/; // [FILT-28] a word that begins with ' reads as text in the wrong quotes

/**
 * A bare word when it would parse back as the same word, otherwise a quoted string: the grammar itself asked (R-523), so a
 * relative date or span (`this_year`, `fri`, `fri..mon`) is quoted however the catalogue grows.
 */
function word(s: string): string {
  const bare = WORD_RE.test(s) && !LOOKS_SPECIAL.test(s) && !(KEYWORDS as readonly string[]).includes(s);
  return bare && readsAsWord(s) ? s : quote(s);
}

/** Whether a value box's grammar reads `s` back as that same word (not a date, a span, a number or a yes/no). */
function readsAsWord(s: string): boolean {
  try {
    const v = peggyParse(s, { startRule: 'BoxValue' }) as { kind?: unknown; v?: unknown };
    return v.kind === 'word' && v.v === s;
  } catch (e) {
    if (e instanceof PeggySyntaxError) return false; // not a value at all: quoted
    throw e;
  }
}

const quote = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
