// Text → AST ([FILT-04], [FILT-07]). The generated parser yields a raw tree; names and values are
// resolved here against the user's properties and tasks, then the result is normalized and validated.
import { LIST_OPS, normalize, type Condition, type Filter, type Literal, type Op, type Value } from './ast';
import {
  parse as peggyParse,
  SyntaxError as PeggySyntaxError,
  type PeggyLocation,
  type RawBoxItem,
} from './generated/parser';
import {
  findField,
  fixedWords,
  isFixedWordsType,
  isTextType,
  type FieldInfo,
  type FieldType,
  type SchemaContext,
} from './fields';
import type { RawNode, RawValue } from './raw';
import { DURATION_NEEDS, parseDuration } from './durations';
import { findOption, normalizeTag } from './literals';
import { nearestField, syntaxHint, unknownNameHint } from './hints';
import { validateFilter } from './validate';

/** [FILT-20] A duration value's minutes: a duration's shape, or a bare number of minutes. */
const minutesOf = (raw: RawValue): number | undefined =>
  raw.kind === 'duration'
    ? parseDuration(raw.text.toLowerCase(), { words: false })
    : raw.kind === 'number'
      ? raw.v
      : undefined;

interface FilterError {
  message: string;
  /** 0-based offset into the text, plus 1-based line and column. */
  offset: number;
  line: number;
  column: number;
}

export type ParseResult = { ok: true; filter: Filter } | { ok: false; error: FilterError };

class ResolveError extends Error {
  constructor(
    message: string,
    readonly loc?: PeggyLocation,
  ) {
    super(message);
  }
}

export function parseFilter(text: string, ctx: SchemaContext): ParseResult {
  let raw: RawNode;
  try {
    raw = peggyParse(text);
  } catch (e) {
    const err = e as { message: string; location?: PeggyLocation };
    const start = err.location?.start ?? { offset: 0, line: 1, column: 1 };
    return { ok: false, error: { message: syntaxHint(text, start.offset) ?? err.message, ...start } }; // [FILT-30]
  }
  let filter: Filter;
  try {
    filter = normalize(resolve(raw, ctx));
  } catch (e) {
    if (!(e instanceof ResolveError)) throw e;
    const start = e.loc?.start ?? { offset: 0, line: 1, column: 1 };
    return { ok: false, error: { message: e.message, ...start } };
  }
  const issues = validateFilter(filter, ctx);
  if (issues.length > 0) return { ok: false, error: { message: issues[0]!.message, offset: 0, line: 1, column: 1 } };
  return { ok: true, filter };
}

/** [FILT-28] A value typed in single quotes is a word with the quotes in it: refused, with the double-quoted form. */
function singleQuoted(raw: RawValue, loc: PeggyLocation): void {
  if (raw.kind === 'list') return raw.items.forEach((item) => singleQuoted(item, loc));
  if (raw.kind === 'squote' || (raw.kind === 'word' && raw.v.startsWith("'")))
    throw new ResolveError(`Text goes in double quotes: "${raw.v.replace(/^'|'$/g, '')}".`, loc);
}

export type ConditionValueResult = { ok: true; condition: Condition } | { ok: false; error: string };

/** Values the box takes as a word, as typed: an option's label, a tag, a fixed word (a status). */
const isWordType = (type: FieldType): boolean =>
  type === 'select' || type === 'multi_select' || type === 'tags' || fixedWords(type) !== undefined;
const NO_LOC: PeggyLocation = { start: { offset: 0, line: 1, column: 1 }, end: { offset: 0, line: 1, column: 1 } };

/**
 * ADR 119: the view editor's value box as one condition's value, read by the grammar's own value
 * rules and checked as a typed filter is. A text is taken as written; an option, a tag or a status as
 * a word (an option may be `id:"…"`); every other type as the filter text writes it. A list's items are
 * separated by commas, an item with a comma in it quoted. `formatConditionValue` writes what this reads.
 */
export function readConditionValue(ctx: SchemaContext, fieldName: string, op: Op, text: string): ConditionValueResult {
  const field = findField(ctx, fieldName);
  if (!field) return { ok: false, error: `Unknown field "${fieldName}".` };
  if (op === 'is_empty' || op === 'not_empty') return checkedCondition(ctx, { field: field.name, op });
  const typed = boxValue(field);
  let value: Value;
  try {
    const raw: RawValue = LIST_OPS.includes(op)
      ? { kind: 'list', items: peggyParse(text, { startRule: 'BoxItems' }).map(typedItem(typed)) }
      : typed(text);
    value = resolveValue(raw, field, op, NO_LOC);
  } catch (e) {
    if (e instanceof ResolveError || e instanceof PeggySyntaxError) return { ok: false, error: e.message };
    throw e;
  }
  return checkedCondition(ctx, { field: field.name, op, value });
}

/** ADR 119: one value as a value box holds it, typed by the field: a text as written, a word type's word, else the grammar's value. */
const boxValue =
  (field: FieldInfo) =>
  (item: string): RawValue =>
    isTextType(field.type)
      ? { kind: 'string', v: item }
      : isWordType(field.type) && !item.startsWith('id:')
        ? { kind: 'word', v: item.trim() }
        : peggyParse(item, { startRule: 'BoxValue' });

/** A list box's item, as the grammar reads it, typed by the field: a quoted item is text. */
const typedItem =
  (typed: (item: string) => RawValue) =>
  (item: RawBoxItem): RawValue =>
    item.kind === 'string' ? { kind: 'string', v: item.v } : typed(item.v);

/** [UI-97] One item of a value box's list: where it is (`to` past any spaces before the next comma), and the value it names, or undefined when it names none. */
export interface BoxItem {
  from: number;
  to: number;
  quoted: boolean;
  value: Literal | undefined;
}

/** [UI-20] [PROP-20] A list's items as a box holds them (`formatBoxList` writes it): a quoted item as written inside its quotes, another trimmed. Null when the text isn't a list's items. */
export const readBoxList = (text: string): string[] | null => boxItemsOf(text)?.map((item) => item.v) ?? null;

/** The box grammar's items, or null when the text isn't a list's items (an unfinished quote, a comma with nothing after it). */
function boxItemsOf(text: string): RawBoxItem[] | null {
  try {
    return peggyParse(text, { startRule: 'BoxItems' });
  } catch (e) {
    if (e instanceof PeggySyntaxError) return null;
    throw e;
  }
}

/**
 * [UI-97] A value box's list, read with the box's own grammar (as `readConditionValue` reads it): each item's place and
 * value, a tag normalised and an option as its id. Null when the text isn't a list's items (an unfinished quote, a comma
 * with nothing after it) or the field is unknown.
 */
export function readBoxItems(ctx: SchemaContext, fieldName: string, text: string): BoxItem[] | null {
  const field = findField(ctx, fieldName);
  const items = boxItemsOf(text);
  if (!field || !items) return null;
  const typed = typedItem(boxValue(field));
  return items.map((item) => ({
    from: item.from,
    to: item.to,
    quoted: item.kind === 'string',
    value: itemValue(typed, item, field),
  }));
}

function itemValue(typed: (item: RawBoxItem) => RawValue, item: RawBoxItem, field: FieldInfo): Literal | undefined {
  try {
    const value = resolveValue({ kind: 'list', items: [typed(item)] }, field, 'in', NO_LOC);
    return Array.isArray(value) ? value[0] : undefined;
  } catch (e) {
    if (e instanceof ResolveError || e instanceof PeggySyntaxError) return undefined; // an item that names nothing yet, as one being typed
    throw e;
  }
}

function checkedCondition(ctx: SchemaContext, condition: Condition): ConditionValueResult {
  const issues = validateFilter(condition, ctx);
  return issues.length > 0 ? { ok: false, error: issues[0]!.message } : { ok: true, condition };
}

function resolve(node: RawNode, ctx: SchemaContext): Filter {
  switch (node.type) {
    case 'and':
      return { all: node.items.map((n) => resolve(n, ctx)) };
    case 'or':
      return { any: node.items.map((n) => resolve(n, ctx)) };
    case 'not':
      return { not: resolve(node.item, ctx) };
    case 'status':
      return { field: 'status', op: 'eq', value: node.value };
    case 'flag':
      return resolveFlag(node.field, ctx, node.loc);
    case 'tag':
      if (node.tag.includes('*')) throw new ResolveError(wildcardTag(node.tag), node.loc); // [FILT-28]
      return { field: 'tags', op: 'contains', value: normalizeTag(node.tag) };
    case 'sql':
      return { sql: node.sql };
    case 'under': {
      const id = 'id' in node.ref ? node.ref.id : resolveTitle(node.ref.title, ctx, node.loc);
      return node.includeSelf ? { under: id, includeSelf: true } : { under: id };
    }
    case 'empty': {
      const field = fieldOrThrow(node.field, ctx, node.loc, !node.negate); // [FILT-30] `no date`'s hint only after `no`
      return { field: field.name, op: node.negate ? 'not_empty' : 'is_empty' };
    }
    case 'cond': {
      singleQuoted(node.value, node.loc); // [FILT-28] typed text only: a value box has no quotes
      const field = fieldOrThrow(node.field, ctx, node.loc);
      return { field: field.name, op: node.op, value: resolveValue(node.value, field, node.op, node.loc) };
    }
  }
}

/**
 * [FILT-28] `#work*`: `*` is no wildcard; what to write for the tag itself, and, when it ends a word (`work*`), for the
 * tags that start with that word (review F4 of 50b30a5: never advice about a stem that isn't one).
 */
function wildcardTag(tag: string): string {
  const t = normalizeTag(tag);
  const stem = /^([^*]+)\*+$/.exec(t)?.[1];
  const prefix = stem ? ` for tags that start with ${stem}, use sql: (Help → Filter syntax);` : '';
  return `"*" isn't a wildcard in #${tag}:${prefix} for the tag “${t}” itself, write tags contains "${t}".`;
}

/** [FILT-21] A bare yes/no field means "is yes", like inbox and someday ([DATA-28], [DATA-30]). */
function resolveFlag(name: string, ctx: SchemaContext, loc: PeggyLocation): Filter {
  const field = fieldOrThrow(name, ctx, loc);
  if (field.type !== 'boolean')
    throw new ResolveError(`${field.alias} needs a comparison, such as ${field.alias} = …`, loc);
  return { field: field.name, op: 'eq', value: true };
}

/**
 * [PROP-21] yes/no words are values only for a yes/no field; for any other field they are the words typed. [FILT-26]
 * [FILT-29] So is a relative date of one word (a day's name, `today`, `Tomorrow`, `Now`: an option's label, any case) for
 * a field whose values are words (review F1 of 35b6edb).
 */
const asTyped = (raw: RawValue, field: FieldInfo): RawValue => {
  if (raw.kind === 'bool' && field.type !== 'boolean') return { kind: 'word', v: raw.text };
  const worded = isWordType(field.type) || isTextType(field.type); // its values are words: an option, a tag, text
  if (raw.kind === 'rel' && worded && raw.text !== undefined && /^[A-Za-z]+$/.test(raw.text))
    return { kind: 'word', v: raw.text };
  if (raw.kind === 'duration' && isTextType(field.type)) return { kind: 'word', v: raw.text }; // `title contains 60M` (review F3 of 4b141ee)
  return raw;
};

function fieldOrThrow(name: string, ctx: SchemaContext, loc: PeggyLocation, afterNo = false): FieldInfo {
  const field = findField(ctx, name);
  if (!field) {
    const near = nearestField(name, ctx); // [FILT-30]: another app's word, else the nearest field
    throw new ResolveError(
      unknownNameHint(name, afterNo) ?? `Unknown field "${name}".${near ? ` Did you mean ${near}?` : ''}`,
      loc,
    );
  }
  return field;
}

function resolveTitle(title: string, ctx: SchemaContext, loc: PeggyLocation): string {
  if (!ctx.tasks) throw new ResolveError(`Can't look up tasks by title here; use under:id:"…".`, loc);
  const ids = ctx.tasks.idsByTitle(title);
  if (ids.length === 0) throw new ResolveError(`No task is titled "${title}".`, loc);
  // arch-exception(hand-written-plural): filter can't import core's plural(), and here there are always two or more.
  if (ids.length > 1) throw new ResolveError(`${ids.length} tasks are titled "${title}"; use under:id:"…".`, loc);
  return ids[0] as string;
}

function resolveValue(typed: RawValue, field: FieldInfo, op: Op, loc: PeggyLocation): Value {
  const raw = asTyped(typed, field); // every branch, `contains` included, sees yes/no words as text for other fields
  if (raw.kind === 'range') return { rel: raw.rel };
  if (raw.kind === 'list')
    return raw.items.map((item) => resolveLiteral(asTyped(item, field), field, loc)) as Literal[];
  if (raw.kind === 'rel') {
    if (field.type !== 'date' && field.type !== 'timestamp')
      throw new ResolveError(`${field.alias} doesn't take relative dates.`, loc);
    return { rel: raw.rel };
  }
  if (op === 'contains' && isTextType(field.type)) {
    return textOf(raw, field, loc);
  }
  return resolveLiteral(raw, field, loc);
}

function textOf(raw: RawValue, field: FieldInfo, loc: PeggyLocation): string {
  if (raw.kind === 'string' || raw.kind === 'word') return raw.v;
  throw new ResolveError(`${field.alias} needs text.`, loc);
}

/** [FILT-17] [FILT-29] One of a fixed-words type's words, in any case (review F3 of 35b6edb); else what it needs: "open or done". */
function fixedWord(raw: RawValue, field: FieldInfo, fail: (what: string) => never): string {
  const words = fixedWords(field.type) ?? [];
  const v = raw.kind === 'word' || raw.kind === 'string' ? raw.v.toLowerCase() : '';
  return words.includes(v) ? v : fail(words.join(' or '));
}

function resolveLiteral(raw: RawValue, field: FieldInfo, loc: PeggyLocation): Literal {
  const fail = (what: string): never => {
    throw new ResolveError(`${field.alias} needs ${what}.`, loc);
  };
  if (isFixedWordsType(field.type)) return fixedWord(raw, field, fail);
  switch (field.type) {
    case 'text':
    case 'long_text':
    case 'url':
      return textOf(raw, field, loc);
    case 'number':
      return raw.kind === 'number' ? raw.v : fail('a number');
    case 'duration':
      return minutesOf(raw) ?? fail(DURATION_NEEDS);
    case 'date':
    case 'timestamp':
      return raw.kind === 'date' ? raw.v : fail('a date (YYYY-MM-DD) or a relative date');
    case 'time':
      return raw.kind === 'time' ? raw.v : fail('a time (HH:MM)');
    case 'boolean':
      return raw.kind === 'bool' ? raw.v : fail('yes or no');
    case 'tags':
      return raw.kind === 'word' || raw.kind === 'string' ? normalizeTag(raw.v) : fail('a tag');
    case 'select':
    case 'multi_select': {
      if (raw.kind === 'id') return raw.v;
      if (raw.kind !== 'word' && raw.kind !== 'string') return fail('an option');
      const options = field.property?.options ?? [];
      const option = findOption(options, raw.v);
      if (!option) {
        const known = options.map((o) => o.label).join(', ');
        // arch-exception(value-words): the filter's reader words its own error for an option in filter text, listing the options
        throw new ResolveError(`"${raw.v}" is not an option of ${field.alias}${known ? ` (${known})` : ''}.`, loc);
      }
      return option.id;
    }
    case 'parent':
      return fail('"no" or "has" (e.g. no parent)');
  }
}
