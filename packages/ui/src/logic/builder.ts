// The view editor's Builder tab ([UI-20]): a filter as rows of conditions. Each row is turned back
// into filter text and parsed by the real grammar, so the Builder, Text and SQL tabs can't disagree.
import {
  findField, formatFilter, isAll, isAny, isCondition, normalize, OPS_BY_TYPE, parseFilter,
  type Condition, type Filter, type Op, type SchemaContext,
} from '@cinnabar/filter';

export interface BuilderCondition {
  kind: 'condition';
  field: string;
  op: Op;
  /** The value as typed (e.g. "today", "P2", "work, vps", "1h"). */
  value: string;
}
/** A node the Builder doesn't edit (a negation, `under:`, raw SQL…), shown as text. */
export interface BuilderCustom {
  kind: 'custom';
  text: string;
  node: Filter;
}
export interface BuilderGroup {
  kind: 'group';
  mode: 'all' | 'any';
  items: (BuilderCondition | BuilderCustom)[];
}
export type BuilderItem = BuilderCondition | BuilderCustom | BuilderGroup;
export interface BuilderModel {
  mode: 'all' | 'any';
  items: BuilderItem[];
}

const TOKEN: Partial<Record<Op, string>> = {
  eq: '=', neq: '!=', lt: '<', lte: '<=', gt: '>', gte: '>=', in: 'in', nin: 'not in', contains: 'contains',
  has_any: 'has_any', has_all: 'has_all', has_none: 'has_none',
};
const LIST_OPS: readonly Op[] = ['in', 'nin', 'has_any', 'has_all', 'has_none'];

/** Human wording for an operator on a field type (as in the mock: "is within", "is at least"). */
export function opLabel(type: string, op: Op): string {
  const date = type === 'date' || type === 'timestamp';
  const select = type === 'select';
  const multi = type === 'tags' || type === 'multi_select';
  const labels: Record<Op, string> = {
    eq: date ? 'is on' : 'is',
    neq: date ? 'is not on' : 'is not',
    lt: date ? 'is before' : select ? 'is lower than' : 'is less than',
    lte: date ? 'is on or before' : select ? 'is at most' : 'is at most',
    gt: date ? 'is after' : select ? 'is higher than' : 'is more than',
    gte: date ? 'is on or after' : select ? 'is at least' : 'is at least',
    in: 'is one of',
    nin: 'is none of',
    contains: multi ? 'has' : 'contains',
    has_any: 'has any of',
    has_all: 'has all of',
    has_none: 'has none of',
    is_empty: 'is empty',
    not_empty: 'is set',
    within: 'is within',
  };
  return labels[op];
}

export const opsFor = (ctx: SchemaContext, field: string): readonly Op[] => {
  const f = findField(ctx, field);
  return f ? OPS_BY_TYPE[f.type] : [];
};

const needsNoValue = (op: Op) => op === 'is_empty' || op === 'not_empty';
const quoteIfNeeded = (v: string) => (/^".*"$/.test(v) || !/[\s&|!()[\],#]/.test(v) ? v : `"${v.replace(/"/g, '\\"')}"`);

/** A condition's value as the Builder shows it. */
export function valueText(c: Condition, ctx: SchemaContext): string {
  if (needsNoValue(c.op)) return '';
  const f = findField(ctx, c.field);
  if (!f) return '';
  const single = (value: unknown) => {
    const text = formatFilter({ field: c.field, op: 'eq', value: value as string }, ctx);
    if (f.type === 'status') return text; // "open"
    return text.replace(new RegExp(`^${f.alias} = `), '');
  };
  if (Array.isArray(c.value)) return c.value.map(single).join(', ');
  if (c.op === 'within') return formatFilter(c, ctx).replace(new RegExp(`^${f.alias} (in|within) `), '');
  if (c.op === 'contains' && (f.type === 'tags' || f.type === 'multi_select')) {
    return formatFilter(c, ctx).replace(/^#/, '').replace(new RegExp(`^${f.alias} contains `), '');
  }
  return single(c.value);
}

/** One Builder row as filter text. */
export function conditionText(c: BuilderCondition, ctx: SchemaContext): string {
  const f = findField(ctx, c.field);
  const alias = f?.alias ?? c.field;
  if (c.op === 'is_empty') return `no ${alias}`;
  if (c.op === 'not_empty') return `has ${alias}`;
  const v = c.value.trim();
  if (c.op === 'within') return /^(this_week|next_week|this_month)$/.test(v) ? `${alias} in ${v}` : `${alias} within ${v}`;
  if (LIST_OPS.includes(c.op)) {
    const items = v.split(',').map((x) => x.trim()).filter(Boolean).map((x) => quoteIfNeeded(x.replace(/^#/, '')));
    return `${alias} ${TOKEN[c.op]} [${items.join(', ')}]`;
  }
  const value = f?.type === 'tags' || f?.type === 'multi_select' ? v.replace(/^#/, '') : v;
  return `${alias} ${TOKEN[c.op]} ${quoteIfNeeded(value)}`;
}

function toCondition(c: Condition, ctx: SchemaContext): BuilderCondition {
  return { kind: 'condition', field: c.field, op: c.op, value: valueText(c, ctx) };
}

function toItem(f: Filter, ctx: SchemaContext, nested: boolean): BuilderItem {
  if (isCondition(f)) return toCondition(f, ctx);
  if (!nested && (isAll(f) || isAny(f))) {
    const children = isAll(f) ? f.all : f.any;
    return { kind: 'group', mode: isAll(f) ? 'all' : 'any', items: children.map((x) => toItem(x, ctx, true) as BuilderCondition | BuilderCustom) };
  }
  return { kind: 'custom', text: formatFilter(f, ctx), node: f };
}

/** Filter → Builder rows. */
export function toBuilder(filter: Filter, ctx: SchemaContext): BuilderModel {
  const f = normalize(filter);
  if (isAll(f) || isAny(f)) {
    const children = isAll(f) ? f.all : f.any;
    return { mode: isAll(f) ? 'all' : 'any', items: children.map((x) => toItem(x, ctx, false)) };
  }
  return { mode: 'all', items: [toItem(f, ctx, false)] };
}

export type BuilderResult = { ok: true; filter: Filter } | { ok: false; error: string; path: number[] };

function itemFilter(item: BuilderCondition | BuilderCustom, ctx: SchemaContext, path: number[]): BuilderResult {
  if (item.kind === 'custom') return { ok: true, filter: item.node };
  const text = conditionText(item, ctx);
  const r = parseFilter(text, ctx);
  if (!r.ok) return { ok: false, error: r.error.message, path };
  if (item.kind === 'condition' && !needsNoValue(item.op) && !item.value.trim()) return { ok: false, error: 'Enter a value.', path };
  return { ok: true, filter: r.filter };
}

/** Builder rows → filter (normalized), or the first row that doesn't parse. */
export function fromBuilder(model: BuilderModel, ctx: SchemaContext): BuilderResult {
  const children: Filter[] = [];
  for (const [i, item] of model.items.entries()) {
    if (item.kind === 'group') {
      const inner: Filter[] = [];
      for (const [j, x] of item.items.entries()) {
        const r = itemFilter(x, ctx, [i, j]);
        if (!r.ok) return r;
        inner.push(r.filter);
      }
      if (inner.length) children.push(item.mode === 'all' ? { all: inner } : { any: inner });
      continue;
    }
    const r = itemFilter(item, ctx, [i]);
    if (!r.ok) return r;
    children.push(r.filter);
  }
  if (model.mode === 'any' && children.length === 0) return { ok: true, filter: { all: [] } };
  return { ok: true, filter: normalize(model.mode === 'all' ? { all: children } : { any: children }) };
}

/** A new, empty condition on a field, with its first operator. */
export function newCondition(ctx: SchemaContext, field = 'status'): BuilderCondition {
  const op = opsFor(ctx, field)[0] ?? 'eq';
  return { kind: 'condition', field, op, value: field === 'status' ? 'open' : '' };
}
