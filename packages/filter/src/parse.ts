// Text → AST ([FILT-04], [FILT-07]). The generated parser yields a raw tree; names and values are
// resolved here against the user's properties and tasks, then the result is normalized and validated.
import { normalize, type Filter, type Literal, type Op, type Value } from './ast';
import { parse as peggyParse, type PeggyLocation } from './generated/parser';
import { findField, STATUS_VALUES, type FieldInfo, type SchemaContext } from './fields';
import type { RawNode, RawValue } from './raw';
import { parseDuration } from './durations';

/** [FILT-20] A duration value's minutes: a duration's shape, or a bare number of minutes. */
const minutesOf = (raw: RawValue): number | undefined =>
  raw.kind === 'duration' ? parseDuration(raw.text, { words: false }) : raw.kind === 'number' ? raw.v : undefined;
import { validateFilter } from './validate';

export interface FilterError {
  message: string;
  /** 0-based offset into the text, plus 1-based line and column. */
  offset: number;
  line: number;
  column: number;
}

export type ParseResult = { ok: true; filter: Filter } | { ok: false; error: FilterError };

class ResolveError extends Error {
  constructor(message: string, readonly loc?: PeggyLocation) {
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
    return { ok: false, error: { message: err.message, ...start } };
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
      return { field: node.field, op: 'eq', value: true }; // [DATA-28], [DATA-30]
    case 'tag':
      return { field: 'tags', op: 'contains', value: normalizeTag(node.tag) };
    case 'sql':
      return { sql: node.sql };
    case 'under': {
      const id = 'id' in node.ref ? node.ref.id : resolveTitle(node.ref.title, ctx, node.loc);
      return node.includeSelf ? { under: id, includeSelf: true } : { under: id };
    }
    case 'empty': {
      const field = fieldOrThrow(node.field, ctx, node.loc);
      return { field: field.name, op: node.negate ? 'not_empty' : 'is_empty' };
    }
    case 'cond': {
      const field = fieldOrThrow(node.field, ctx, node.loc);
      return { field: field.name, op: node.op, value: resolveValue(node.value, field, node.op, node.loc) };
    }
  }
}

function fieldOrThrow(name: string, ctx: SchemaContext, loc: PeggyLocation): FieldInfo {
  const field = findField(ctx, name);
  if (!field) throw new ResolveError(`Unknown field "${name}".`, loc);
  return field;
}

function resolveTitle(title: string, ctx: SchemaContext, loc: PeggyLocation): string {
  if (!ctx.tasks) throw new ResolveError(`Can't look up tasks by title here; use under:id:"…".`, loc);
  const ids = ctx.tasks.idsByTitle(title);
  if (ids.length === 0) throw new ResolveError(`No task is titled "${title}".`, loc);
  if (ids.length > 1) throw new ResolveError(`${ids.length} tasks are titled "${title}"; use under:id:"…".`, loc);
  return ids[0] as string;
}

/** [DATA-08] `#Work` → `work`. */
export const normalizeTag = (tag: string) => tag.trim().replace(/^#/, '').toLowerCase();

function resolveValue(raw: RawValue, field: FieldInfo, op: Op, loc: PeggyLocation): Value {
  if (raw.kind === 'range') return { rel: raw.rel };
  if (raw.kind === 'list') return raw.items.map((item) => resolveLiteral(item, field, loc)) as Literal[];
  if (raw.kind === 'rel') {
    if (field.type !== 'date' && field.type !== 'timestamp') throw new ResolveError(`${field.alias} doesn't take relative dates.`, loc);
    return { rel: raw.rel };
  }
  if (op === 'contains' && (field.type === 'text' || field.type === 'long_text' || field.type === 'url')) {
    return textOf(raw, field, loc);
  }
  return resolveLiteral(raw, field, loc);
}

function textOf(raw: RawValue, field: FieldInfo, loc: PeggyLocation): string {
  if (raw.kind === 'string' || raw.kind === 'word') return raw.v;
  throw new ResolveError(`${field.alias} needs text.`, loc);
}

function resolveLiteral(raw: RawValue, field: FieldInfo, loc: PeggyLocation): Literal {
  const fail = (what: string): never => {
    throw new ResolveError(`${field.alias} needs ${what}.`, loc);
  };
  switch (field.type) {
    case 'text':
    case 'long_text':
    case 'url':
      return textOf(raw, field, loc);
    case 'number':
      return raw.kind === 'number' ? raw.v : fail('a number');
    case 'duration':
      return minutesOf(raw) ?? fail('a duration such as 45m or 1h 30m');
    case 'date':
    case 'timestamp':
      return raw.kind === 'date' ? raw.v : fail('a date (YYYY-MM-DD) or a relative date');
    case 'time':
      return raw.kind === 'time' ? raw.v : fail('a time (HH:MM)');
    case 'boolean':
      return raw.kind === 'bool' ? raw.v : fail('true or false');
    case 'status': {
      const v = raw.kind === 'word' || raw.kind === 'string' ? raw.v : '';
      return (STATUS_VALUES as readonly string[]).includes(v) ? v : fail('open or done');
    }
    case 'tags':
      return raw.kind === 'word' || raw.kind === 'string' ? normalizeTag(raw.v) : fail('a tag');
    case 'select':
    case 'multi_select': {
      if (raw.kind === 'id') return raw.v;
      if (raw.kind !== 'word' && raw.kind !== 'string') return fail('an option');
      const options = field.property?.options ?? [];
      const option =
        options.find((o) => o.label === raw.v) ?? options.find((o) => o.label.toLowerCase() === raw.v.toLowerCase());
      if (!option) {
        const known = options.map((o) => o.label).join(', ');
        throw new ResolveError(`"${raw.v}" is not an option of ${field.alias}${known ? ` (${known})` : ''}.`, loc);
      }
      return option.id;
    }
    case 'parent':
      return fail('"no" or "has" (e.g. no parent)');
  }
}
