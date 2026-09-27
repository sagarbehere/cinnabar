// invert(filter, task) → the minimal change that makes the task match ([INV-01]–[INV-24]).
import {
  isAll, isAny, isCondition, isNot, isRelRange, isRelValue, isSql, isUnder,
  type Condition, type Filter, type Literal, type Op,
} from './ast';
import type { CompileContext } from './compile';
import { resolveRelDate, resolveRelRange } from './dates';
import { evaluateFilter, type TaskRow } from './evaluate';
import { findField, isMultiValue, type FieldInfo } from './fields';
import { optionRank } from './resolve';

/** One change to a task. Values are resolved (relative dates are already concrete dates). */
export type Change =
  | { field: string; action: 'set'; value: Literal }
  | { field: string; action: 'clear' }
  | { field: string; action: 'add' | 'remove'; value: string };

export type InvertResult = { ok: true; changes: Change[] } | { ok: false; reason: string };

export interface InvertContext extends CompileContext {
  /** Ancestors of a task, nearest first; used for reparenting and cycle checks. */
  ancestorIdsOf(id: string): readonly string[] | undefined;
}

class Uninvertible extends Error {}
const fail = (reason: string): never => {
  throw new Uninvertible(reason);
};

export function invertFilter(filter: Filter, row: TaskRow, ctx: InvertContext): InvertResult {
  if (containsSql(filter)) return { ok: false, reason: 'Filters with raw SQL can’t infer changes.' }; // [INV-17]
  if (evaluateFilter(filter, row, ctx)) return { ok: true, changes: [] }; // [INV-01]
  try {
    const changes = merge(inv(filter, row, ctx));
    // [INV-24] The merged change must actually make the task match.
    if (!evaluateFilter(filter, applyChanges(row, changes, ctx), ctx)) {
      return { ok: false, reason: 'No single change makes the task match this filter.' };
    }
    return { ok: true, changes };
  } catch (e) {
    if (e instanceof Uninvertible) return { ok: false, reason: e.message };
    throw e;
  }
}

const containsSql = (f: Filter): boolean =>
  isSql(f) || (isAll(f) && f.all.some(containsSql)) || (isAny(f) && f.any.some(containsSql)) || (isNot(f) && containsSql(f.not));

function inv(f: Filter, row: TaskRow, ctx: InvertContext): Change[] {
  if (evaluateFilter(f, row, ctx)) return []; // [INV-18]
  if (isAll(f)) return f.all.flatMap((child) => inv(child, row, ctx)); // [INV-02]
  if (isAny(f)) return fail('Several ways to match (an "any" group); add an explicit rule.'); // [INV-14]
  if (isUnder(f)) return underChange(f.under, row, ctx);
  if (isNot(f)) {
    const g = f.not; // [INV-21] push negation inward
    if (isNot(g)) return inv(g.not, row, ctx);
    if (isAll(g)) return inv({ any: g.all.map((x) => ({ not: x })) }, row, ctx);
    if (isAny(g)) return inv({ all: g.any.map((x) => ({ not: x })) }, row, ctx);
    if (isCondition(g)) return leaf(negate(g), row, ctx);
    return fail('This negated condition can’t infer a change.');
  }
  if (isCondition(f)) return leaf(f, row, ctx);
  return fail('Unsupported filter.');
}

function underChange(target: string, row: TaskRow, ctx: InvertContext): Change[] {
  // [INV-23] can't move a task under itself or its own descendant.
  if (target === row.id || (ctx.ancestorIdsOf(target) ?? []).includes(row.id)) {
    return fail('A task can’t be moved into its own subtree.');
  }
  return [{ field: 'parent_id', action: 'set', value: target }]; // [INV-11]
}

type NegatedCondition = Condition | { field: string; op: 'not_contains' | 'not_has_all'; value?: Condition['value'] };

const COMPLEMENT: Partial<Record<Op, Op>> = {
  eq: 'neq', neq: 'eq', lt: 'gte', gte: 'lt', gt: 'lte', lte: 'gt',
  in: 'nin', nin: 'in', is_empty: 'not_empty', not_empty: 'is_empty', has_any: 'has_none', has_none: 'has_any',
};

// Negation is only called when the positive condition holds, so the value is non-empty and the
// complementary operator is equivalent.
function negate(c: Condition): NegatedCondition {
  if (c.op === 'contains') return { ...c, op: 'not_contains' };
  if (c.op === 'has_all') return { ...c, op: 'not_has_all' };
  const op = COMPLEMENT[c.op];
  return op ? { ...c, op } : fail('This negated condition can’t infer a change.');
}

function leaf(c: NegatedCondition, row: TaskRow, ctx: InvertContext): Change[] {
  const field = findField(ctx, c.field);
  if (!field) return fail(`Unknown field "${c.field}".`);
  if (!field.settable) return fail(`${field.alias} can’t be changed by a drop.`); // [INV-16], [INV-22]
  const name = field.name;

  if (isMultiValue(field.type)) {
    const items = Array.isArray(row[name]) ? (row[name] as string[]) : [];
    const values = (Array.isArray(c.value) ? c.value : [c.value]) as string[];
    switch (c.op) {
      case 'contains':
        return [{ field: name, action: 'add', value: c.value as string }]; // [INV-07]
      case 'has_any':
        return values.length === 1 ? [{ field: name, action: 'add', value: values[0] as string }] : fail('Several tags would match; add an explicit rule.'); // [INV-05], [INV-06]
      case 'has_all':
        return values.filter((v) => !items.includes(v)).map((value) => ({ field: name, action: 'add' as const, value }));
      case 'not_contains':
      case 'has_none':
        return values.filter((v) => items.includes(v)).map((value) => ({ field: name, action: 'remove' as const, value })); // [INV-08]
      case 'not_has_all':
        return values.length === 1 ? [{ field: name, action: 'remove', value: values[0] as string }] : fail('Several values could be removed; add an explicit rule.');
      case 'is_empty':
        return [{ field: name, action: 'clear' }];
      default:
        return fail(`"${c.op}" on ${field.alias} can’t infer a change.`);
    }
  }

  if (field.type === 'boolean' && (c.op === 'eq' || c.op === 'neq') && typeof c.value === 'boolean') {
    return [{ field: name, action: 'set', value: c.op === 'eq' ? c.value : !c.value }]; // [INV-25]
  }

  switch (c.op) {
    case 'is_empty':
      return [{ field: name, action: 'clear' }]; // [INV-12]
    case 'eq':
      return [{ field: name, action: 'set', value: concrete(c as Condition, field, ctx) }]; // [INV-04]
    case 'in': {
      const values = c.value as Literal[];
      return values.length === 1 ? [{ field: name, action: 'set', value: values[0] as Literal }] : fail('Several values would match; add an explicit rule.'); // [INV-20]
    }
    case 'lte':
    case 'gte':
      // [INV-19] inclusive date bound → the bound itself.
      return field.type === 'date' ? [{ field: name, action: 'set', value: concrete(c as Condition, field, ctx) }] : fail(`A range on ${field.alias} has no natural value; add an explicit rule.`);
    case 'within': {
      const v = c.value;
      if (field.type !== 'date' || !isRelValue(v) || !isRelRange(v.rel) || typeof v.rel !== 'string') {
        return fail('This range has no natural date; add an explicit rule.'); // [INV-15]
      }
      const [start, end] = resolveRelRange(v.rel, ctx);
      const value = ctx.today >= start && ctx.today <= end ? ctx.today : start; // [INV-09], [INV-10]
      return [{ field: name, action: 'set', value }];
    }
    default:
      return fail(`"${c.op}" on ${field.alias} has no single value to set; add an explicit rule.`); // [INV-20]
  }
}

function concrete(c: Condition, field: FieldInfo, ctx: InvertContext): Literal {
  const v = c.value;
  if (isRelValue(v)) {
    if (isRelRange(v.rel)) return fail('A range has no single value.');
    return resolveRelDate(v.rel, ctx);
  }
  if (v === undefined || Array.isArray(v)) return fail(`No single value for ${field.alias}.`);
  return v;
}

/** [INV-02], [INV-03] Merges changes; conflicting changes to one field make the filter uninvertible. */
function merge(changes: Change[]): Change[] {
  const out: Change[] = [];
  for (const c of changes) {
    if (out.some((o) => sameChange(o, c))) continue;
    const clash = out.find((o) => o.field === c.field && conflicts(o, c));
    if (clash) fail(`Conflicting changes to ${c.field}.`);
    out.push(c);
  }
  return out;
}

const valueOf = (c: Change) => ('value' in c ? c.value : undefined);
const sameChange = (a: Change, b: Change) => a.field === b.field && a.action === b.action && valueOf(a) === valueOf(b);

function conflicts(a: Change, b: Change): boolean {
  if (a.action === 'set' || b.action === 'set' || a.action === 'clear' || b.action === 'clear') return true;
  return a.value === b.value; // add v vs remove v
}

/** Applies changes to a row (as the inverter and drop-rule validation see it). */
export function applyChanges(row: TaskRow, changes: readonly Change[], ctx: InvertContext): TaskRow {
  const next: TaskRow = { ...row };
  for (const c of changes) {
    const field = findField(ctx, c.field);
    const multi = field ? isMultiValue(field.type) : false;
    if (c.field === 'parent_id') {
      const parent = c.action === 'set' ? (c.value as string) : null;
      next.parent_id = parent;
      next.ancestor_ids = parent ? [parent, ...(ctx.ancestorIdsOf(parent) ?? [])] : [];
      next.depth = next.ancestor_ids.length;
      continue;
    }
    if (c.action === 'clear') next[c.field] = multi ? [] : null;
    else if (c.action === 'set') next[c.field] = c.value;
    else {
      const items = Array.isArray(next[c.field]) ? [...(next[c.field] as string[])] : [];
      next[c.field] = c.action === 'add' ? (items.includes(c.value) ? items : [...items, c.value].sort()) : items.filter((v) => v !== c.value);
    }
    if (field?.type === 'select') {
      next[`${field.name}__rank`] = c.action === 'set' ? optionRank(field, c.value) : null;
    }
  }
  return next;
}
