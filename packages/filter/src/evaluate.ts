// Reference evaluator: the same semantics as compile.ts, in plain TypeScript over one tasks_v row.
// Used to check the compiler ([FILT-13]) and by the inverter ([INV-01], [INV-24]).
import {
  isAll,
  isAny,
  isCondition,
  isNot,
  isSql,
  isUnder,
  movesWithNow,
  type Condition,
  type Filter,
  type Literal,
} from './ast';
import { comparesRank, foldsCase, type CompileContext, type FoldedOp } from './compile';
import {
  findField,
  instantColumnOf,
  isMultiValue,
  isTextType,
  rankColumn,
  type FieldInfo,
  type Status,
  type TaskKind,
} from './fields';
import { formText, nowForms, nowTests, passes } from './now';
import { asciiLower, dateBounds, optionRank } from './resolve';

/**
 * One `tasks_v` row with JSON columns decoded: `tags`, `multi_select` properties and `ancestor_ids`
 * are arrays. Booleans may be 0/1 (as SQLite returns them) or true/false. `status` and `kind` are as read
 * (`tasks_v` projects them so, ADR 113, ADR 260): required, so a row built by hand holds them as a task with nothing
 * stored reads them.
 */
export type TaskRow = Record<string, unknown> & {
  id: string;
  ancestor_ids?: readonly string[];
  status: Status;
  kind: TaskKind;
};

export function evaluateFilter(filter: Filter, row: TaskRow, ctx: CompileContext): boolean {
  if (isAll(filter)) return filter.all.every((f) => evaluateFilter(f, row, ctx));
  if (isAny(filter)) return filter.any.some((f) => evaluateFilter(f, row, ctx));
  if (isNot(filter)) return !evaluateFilter(filter.not, row, ctx);
  if (isUnder(filter)) {
    return (filter.includeSelf === true && row.id === filter.under) || (row.ancestor_ids ?? []).includes(filter.under);
  }
  if (isSql(filter)) throw new Error('The reference evaluator cannot evaluate raw SQL.');
  if (isCondition(filter)) {
    const field = findField(ctx, filter.field);
    if (!field) throw new Error(`Unknown field "${filter.field}"`);
    return leaf(filter, field, row, ctx);
  }
  throw new Error(`Unknown filter node ${JSON.stringify(filter)}`);
}

const norm = (v: unknown): unknown => (typeof v === 'boolean' ? (v ? 1 : 0) : v);
const isEmptyValue = (v: unknown) => v === null || v === undefined;

function leaf(c: Condition, field: FieldInfo, row: TaskRow, ctx: CompileContext): boolean {
  // tasks_v exposes every yes/no as coalesce(…, 0): unset means no ([DATA-31], ADR 071).
  const raw = field.type === 'boolean' ? norm(row[field.name] ?? false) : row[field.name]; // [FILT-16] not set reads as no

  if (isMultiValue(field.type)) {
    const items = Array.isArray(raw) ? (raw as unknown[]) : [];
    const values = (c.value ?? []) as Literal[];
    switch (c.op) {
      case 'is_empty':
        return items.length === 0;
      case 'not_empty':
        return items.length > 0;
      case 'contains':
        return items.includes(c.value);
      case 'has_any':
        return values.some((v) => items.includes(v));
      case 'has_all':
        return values.every((v) => items.includes(v));
      case 'has_none':
        return !values.some((v) => items.includes(v));
      default:
        throw new Error(`"${c.op}" is not valid for ${field.alias}`);
    }
  }

  const textual = isTextType(field.type);
  const empty = isEmptyValue(raw) || (textual && raw === '');
  if (c.op === 'is_empty') return empty;
  if (c.op === 'not_empty') return !empty;

  if (field.type === 'date' || field.type === 'timestamp') return dateLeaf(c, field, row, ctx);

  if (comparesRank(field, c.op)) return rankLeaf(c, field, row);

  if (foldsCase(field, c.op)) return foldedTextLeaf(c.op as FoldedOp, raw, c.value);
  const v = norm(raw);
  const target = norm(c.value);
  switch (c.op) {
    case 'eq':
      return !isEmptyValue(v) && v === target;
    case 'neq':
      return isEmptyValue(v) || v !== target;
    case 'lt':
      return !isEmptyValue(v) && (v as number) < (target as number);
    case 'lte':
      return !isEmptyValue(v) && (v as number) <= (target as number);
    case 'gt':
      return !isEmptyValue(v) && (v as number) > (target as number);
    case 'gte':
      return !isEmptyValue(v) && (v as number) >= (target as number);
    case 'in':
      return !isEmptyValue(v) && (c.value as Literal[]).map(norm).includes(v);
    case 'nin':
      return isEmptyValue(v) || !(c.value as Literal[]).map(norm).includes(v);
    case 'contains':
      return !isEmptyValue(v) && asciiLower(String(v)).includes(asciiLower(String(c.value)));
    default:
      throw new Error(`"${c.op}" is not valid for ${field.alias}`);
  }
}

/** [FILT-03] A select's options compared by their order, as `compile.ts`'s `rankSql`: highest first. */
function rankLeaf(c: Condition, field: FieldInfo, row: TaskRow): boolean {
  const rank = row[rankColumn(field.name)];
  if (isEmptyValue(rank)) return false;
  const r = optionRank(field, c.value as Literal);
  const x = rank as number;
  return c.op === 'gte' ? x <= r : c.op === 'gt' ? x < r : c.op === 'lte' ? x >= r : x > r;
}

/** [FILT-29] ADR 227: a text field's =, !=, in and not in, ignoring case A–Z only, as the compiler's `lower()`. */
function foldedTextLeaf(op: FoldedOp, raw: unknown, value: unknown): boolean {
  const fold = (x: unknown) => (typeof x === 'string' ? asciiLower(x) : x);
  const v = isEmptyValue(raw) ? null : fold(raw);
  const targets = (Array.isArray(value) ? value : [value]).map(fold);
  const found = v !== null && targets.includes(v);
  return op === 'eq' || op === 'in' ? found : !found;
}

/** [FILT-22] [FILT-23] A condition on now, as `compile.ts`'s `nowSql` reads it: the first form of the value that is set, against its test. */
function nowLeaf(c: Condition, field: FieldInfo, row: TaskRow, ctx: CompileContext): boolean {
  const tests = nowTests(c, ctx);
  for (const f of nowForms(field)) {
    const values = f.columns.map((col) => row[col]);
    if (values.every((v) => typeof v === 'string')) return passes(tests[f.test], formText(f, values as string[]));
  }
  return c.op === 'neq'; // [FILT-16] an empty value: only != matches
}

/** A date condition: within its day bounds, the opposite for `!=` (an empty value matches only `!=`); one on now, by `nowLeaf`. */
function dateLeaf(c: Condition, field: FieldInfo, row: TaskRow, ctx: CompileContext): boolean {
  if (movesWithNow(c.value)) return nowLeaf(c, field, row, ctx);
  const raw = row[field.name];
  if (typeof raw !== 'string') return c.op === 'neq';
  // [DATA-48] A fixed time's day is its instant's in the clock's zone, as the compiler reads it.
  const atColumn = instantColumnOf(field);
  const at = atColumn === undefined ? null : row[atColumn];
  const timed = typeof at === 'string';
  const b = dateBounds(c, timed ? { ...field, type: 'timestamp' } : field, ctx);
  const v = timed ? at : raw;
  const inRange = (b.lo === undefined || v >= (b.lo as string)) && (b.hi === undefined || v < (b.hi as string));
  return c.op === 'neq' ? !inRange : inRange;
}
