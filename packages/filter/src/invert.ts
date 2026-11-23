// invert(filter, task) → the minimal change that makes the task match ([INV-01]–[INV-24]).
import {
  hasRawSql,
  isAll,
  isAny,
  isCondition,
  isNot,
  isRelNow,
  isDateRange,
  isHourRange,
  isRelRange,
  isRelValue,
  isUnder,
  type Condition,
  type Filter,
  type Literal,
  type Op,
} from './ast';
import type { CompileContext } from './compile';
import { resolveRelDate, resolveRelRange, type IsoDate } from './dates';
import { evaluateFilter, type TaskRow } from './evaluate';
import {
  dateGroupOf,
  findField,
  fromColumn,
  instantColumnOf,
  isMultiValue,
  ownColumn,
  rankColumn,
  type FieldInfo,
} from './fields';
import { optionRank } from './resolve';

/** One change to a task. Values are resolved (relative dates are already concrete dates). */
export type Change =
  | { field: string; action: 'set'; value: Literal }
  | { field: string; action: 'clear' }
  | { field: string; action: 'add' | 'remove'; value: string };

export type InvertResult = { ok: true; changes: Change[] } | { ok: false; reason: string };

export interface InvertContext extends CompileContext {
  /** Ancestors of a task, nearest first; used for reparenting and cycle checks. */
  ancestorIdsOf: (id: string) => readonly string[] | undefined;
  /** [DATA-31] The inherited fields: the built-ins switched on, by name, and the inherited properties, by key. */
  inheritedFields: readonly string[];
  /**
   * What a child of `parentId` inherits, by field: a yes/no field true or false, any other the value passed
   * down or null (ADR 158). Only the fields of `inheritedFields`, and each inherited date's instant
   * (`instantColumnOf`) from the task its date comes from ([DATA-48]).
   */
  inheritedUnder: (parentId: string) => Readonly<Record<string, unknown>>;
  /**
   * [DATA-46] [DATA-48] The instant a write of a fixed date keeps with the task's own time and zone: the group writer's, so the
   * plan reads a date it sets on the day the write will put it; null when this device doesn't know the zone.
   */
  instantIn: (date: IsoDate, time: string, zone: string) => string | null;
}

class Uninvertible extends Error {}
const fail = (reason: string): never => {
  throw new Uninvertible(reason);
};

export function invertFilter(filter: Filter, row: TaskRow, ctx: InvertContext): InvertResult {
  if (hasRawSql(filter)) return { ok: false, reason: 'Filters with raw SQL can’t infer changes.' }; // [INV-17]
  if (evaluateFilter(filter, row, ctx)) return { ok: true, changes: [] }; // [INV-01]
  try {
    const changes = plan(filter, row, ctx);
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

/**
 * [INV-26] The merged changes; when they move the task, the rest planned again on the task as moved, since a
 * move changes what it inherits (ADR 158): a yes/no value is set only where the new branch gives the wrong one.
 */
function plan(filter: Filter, row: TaskRow, ctx: InvertContext): Change[] {
  const changes = merge(inv(filter, row, ctx));
  const move = changes.find((c) => c.field === 'parent_id');
  if (!move || !movesTask(row, move)) return changes;
  return merge([move, ...inv(filter, applyChanges(row, [move], ctx), ctx)]);
}

/** Whether a parent change puts the task under another parent: one to its own parent is no move ([TREE-15]). */
const movesTask = (row: TaskRow, c: Change) => (c.action === 'set' ? c.value : null) !== (row.parent_id ?? null);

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
  eq: 'neq',
  neq: 'eq',
  lt: 'gte',
  gte: 'lt',
  gt: 'lte',
  lte: 'gt',
  in: 'nin',
  nin: 'in',
  is_empty: 'not_empty',
  not_empty: 'is_empty',
  has_any: 'has_none',
  has_none: 'has_any',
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

  if (isMultiValue(field.type)) return listChanges(c, row, field);

  if (field.type === 'boolean' && (c.op === 'eq' || c.op === 'neq') && typeof c.value === 'boolean') {
    return [{ field: name, action: 'set', value: c.op === 'eq' ? c.value : !c.value }]; // [INV-25]
  }

  switch (c.op) {
    case 'is_empty':
      return [{ field: name, action: 'clear' }]; // [INV-12]
    case 'eq':
      return [{ field: name, action: 'set', value: eqValue(c, field, ctx) }]; // [INV-04]
    case 'in': {
      const values = c.value as Literal[];
      return values.length === 1
        ? [{ field: name, action: 'set', value: values[0] as Literal }]
        : fail('Several values would match; add an explicit rule.'); // [INV-20]
    }
    case 'lte':
    case 'gte':
      // [INV-19] inclusive date bound → the bound itself.
      return field.type === 'date'
        ? [{ field: name, action: 'set', value: concrete(c as Condition, field, ctx) }]
        : fail(`A range on ${field.alias} has no natural value; add an explicit rule.`);
    case 'within':
      return [{ field: name, action: 'set', value: periodDate(c, field, ctx) }];
    default:
      return fail(`"${c.op}" on ${field.alias} has no single value to set; add an explicit rule.`); // [INV-20]
  }
}

/** A drop's change to a list (tags, a multi-select) from a negated condition on it: what to add, remove or clear. */
function listChanges(c: NegatedCondition, row: TaskRow, field: FieldInfo): Change[] {
  const name = field.name;
  const items = Array.isArray(row[name]) ? (row[name] as string[]) : [];
  const values = (Array.isArray(c.value) ? c.value : [c.value]) as string[];
  switch (c.op) {
    case 'contains':
      return [{ field: name, action: 'add', value: c.value as string }]; // [INV-07]
    case 'has_any':
      return values.length === 1
        ? [{ field: name, action: 'add', value: values[0] as string }]
        : fail('Several tags would match; add an explicit rule.'); // [INV-05], [INV-06]
    case 'has_all':
      return values.filter((v) => !items.includes(v)).map((value) => ({ field: name, action: 'add' as const, value }));
    case 'not_contains':
    case 'has_none':
      return values
        .filter((v) => items.includes(v))
        .map((value) => ({ field: name, action: 'remove' as const, value })); // [INV-08]
    case 'not_has_all':
      return values.length === 1
        ? [{ field: name, action: 'remove', value: values[0] as string }]
        : fail('Several values could be removed; add an explicit rule.');
    case 'is_empty':
      return [{ field: name, action: 'clear' }];
    default:
      return fail(`"${c.op}" on ${field.alias} can’t infer a change.`);
  }
}

/** [INV-04] The value `=` sets; [INV-29] `= this week` is `in this week` (ADR 221 decision 5). */
const eqValue = (c: NegatedCondition, field: FieldInfo, ctx: InvertContext): Literal =>
  isSpan(c.value) ? periodDate(c, field, ctx) : concrete(c as Condition, field, ctx);

/** Whether a value is a span ([FILT-27]: a comparison's value may be one). */
const isSpan = (v: Condition['value']): boolean => isRelValue(v) && isRelRange(v.rel);

/**
 * [INV-09] [INV-10] [INV-15] [INV-28] A date in a named period or a range `A..B` ([INV-29]): today when it is in it, else
 * its first day; none when it is over.
 */
function periodDate(c: NegatedCondition, field: FieldInfo, ctx: InvertContext): Literal {
  const v = c.value;
  if (
    field.type !== 'date' ||
    !isRelValue(v) ||
    !isRelRange(v.rel) ||
    !(typeof v.rel === 'string' || isDateRange(v.rel))
  ) {
    return fail('This range has no natural date; add an explicit rule.'); // [INV-15]
  }
  const [start, end] = resolveRelRange(v.rel, ctx);
  if (end < ctx.today) return fail('This period is over, so no date in it is ahead; add an explicit rule.'); // [INV-28] ADR 221
  return ctx.today >= start && ctx.today <= end ? ctx.today : start;
}

function concrete(c: Condition, field: FieldInfo, ctx: InvertContext): Literal {
  const v = c.value;
  if (isRelValue(v)) {
    if (isRelRange(v.rel)) {
      // [INV-19] [INV-29] an inclusive bound against a span of days is its edge: `<= this week` its last day, `>= …` its first
      // (only `<=` and `>=` reach here with a span: `=` goes to `periodDate`, the rest fail before)
      if (isHourRange(v.rel)) return fail('A range has no single value.');
      const [first, last] = resolveRelRange(v.rel, ctx);
      return c.op === 'lte' ? last : first;
    }
    if (isRelNow(v.rel)) return fail('Now moves, so no value keeps matching it; add an explicit rule.'); // [INV-27] D119: lt, gt, neq and spans fail before, as any range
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

/**
 * Applies changes to a row (as the inverter and drop-rule validation see it). A parent change comes first, as
 * in the write (the move, then the values; [INV-26], ADR 158).
 */
export function applyChanges(row: TaskRow, changes: readonly Change[], ctx: InvertContext): TaskRow {
  const next: TaskRow = { ...row };
  const move = changes.filter((c) => c.field === 'parent_id').at(-1); // the last one wins, as in the write
  if (move && movesTask(next, move)) moveTo(next, move.action === 'set' ? (move.value as string) : null, ctx);
  for (const c of changes) {
    if (c.field === 'parent_id') continue;
    // A field left without a value of the task's own shows what its parent passes down from then on, so a
    // later change in the step starts from that, as `afterRules` writes it ([DATA-31], [DATA-40], ADR 158).
    if (applyOne(next, c, ctx) && ctx.inheritedFields.includes(c.field)) inheritAgain(next, c.field, ctx);
  }
  return next;
}

/** One change to a field of `next`; whether it leaves the field with no value of the task's own (a clear, or [DATA-40] a list emptied). */
function applyOne(next: TaskRow, c: Change, ctx: InvertContext): boolean {
  const field = findField(ctx, c.field);
  const multi = field ? isMultiValue(field.type) : false;
  if (c.action === 'clear') next[c.field] = multi ? [] : null;
  else if (c.action === 'set') next[c.field] = c.value;
  else {
    const items = Array.isArray(next[c.field]) ? [...(next[c.field] as string[])] : [];
    next[c.field] =
      c.action === 'add'
        ? items.includes(c.value)
          ? items
          : [...items, c.value].sort()
        : items.filter((v) => v !== c.value);
  }
  if (field?.type === 'select') next[rankColumn(field.name)] = c.action === 'set' ? optionRank(field, c.value) : null;
  plannedInstant(next, c, field, ctx);
  return c.action === 'clear' || (multi && (next[c.field] as unknown[]).length === 0);
}

/**
 * [INV-26] A field the task no longer holds itself shows what its parent passes down, as `tasks_v` would
 * show it; at the top level, nothing (a yes/no: no) (ADR 158).
 */
function inheritAgain(next: TaskRow, name: string, ctx: InvertContext): void {
  const passed = typeof next.parent_id === 'string' ? ctx.inheritedUnder(next.parent_id) : {};
  const field = findField(ctx, name);
  const nothing = field?.type === 'boolean' ? false : field && isMultiValue(field.type) ? [] : null;
  [next[name], next[ownColumn(name)]] = [passed[name] ?? nothing, null];
  inheritInstant(next, field, passed);
  if (field?.type === 'select')
    next[rankColumn(name)] = next[name] == null ? null : optionRank(field, next[name] as Literal);
}

/**
 * [TREE-15] The task under `parent` (null: the top level): a yes/no field's own value is cleared, so it shows
 * the new branch's; at the top level its effective value becomes its own. Any other inherited field shows its
 * own value, else what the new parent passes down (ADR 158).
 */
function moveTo(next: TaskRow, parent: string | null, ctx: InvertContext): void {
  next.parent_id = parent;
  next.ancestor_ids = parent ? [parent, ...(ctx.ancestorIdsOf(parent) ?? [])] : [];
  next.depth = next.ancestor_ids.length;
  const passed = parent === null ? null : ctx.inheritedUnder(parent);
  for (const name of ctx.inheritedFields) {
    const field = findField(ctx, name);
    if (field?.type === 'boolean') rebaseFlag(next, name, passed);
    else next[name] = next[ownColumn(name)] ?? passed?.[name] ?? null;
    instantAfterMove(next, field, passed);
    if (field?.type === 'select')
      next[rankColumn(name)] = next[name] == null ? null : optionRank(field, next[name] as Literal);
  }
}

/**
 * [TREE-15] A yes/no field after a move: under a parent (`passed`, what it passes down), its own value cleared;
 * at the top level (null), what it showed becomes its own, where a task up its chain held one, as the write does.
 */
function rebaseFlag(next: TaskRow, name: string, passed: Readonly<Record<string, unknown>> | null): void {
  if (passed) [next[name], next[ownColumn(name)]] = [passed[name] ?? false, null];
  else next[ownColumn(name)] = next[fromColumn(name)] == null ? null : (next[name] ?? null);
}

/**
 * [DATA-48] [DATA-46] A date the plan sets keeps the task's own time and zone, as the write does, so its instant is the one the
 * write will store (`instantIn`); a date cleared, or one without a time of its own, has none.
 */
function plannedInstant(next: TaskRow, c: Change, field: FieldInfo | undefined, ctx: InvertContext): void {
  const g = field && dateGroupOf(field);
  if (g?.at === undefined || g.zone === undefined) return;
  const [time, zone] = [next[ownColumn(g.time)], next[ownColumn(g.zone)]];
  const kept =
    c.action === 'set' && typeof c.value === 'string' && typeof time === 'string' && typeof zone === 'string';
  const instant = kept ? ctx.instantIn(c.value as IsoDate, time, zone) : null;
  [next[g.at], next[ownColumn(g.at)]] = [instant, instant];
}

/** [DATA-48] A date the task no longer holds itself comes down with its instant. */
function inheritInstant(next: TaskRow, field: FieldInfo | undefined, passed: Readonly<Record<string, unknown>>): void {
  const at = field && instantColumnOf(field);
  if (at !== undefined) [next[at], next[ownColumn(at)]] = [passed[at] ?? null, null];
}

/** [DATA-48] After a move, a date's instant comes from wherever its date does: the task's own, else the new parent's. */
function instantAfterMove(
  next: TaskRow,
  field: FieldInfo | undefined,
  passed: Readonly<Record<string, unknown>> | null,
): void {
  const at = field && instantColumnOf(field);
  if (at === undefined || field === undefined) return;
  next[at] = next[ownColumn(field.name)] != null ? (next[ownColumn(at)] ?? null) : (passed?.[at] ?? null);
}
