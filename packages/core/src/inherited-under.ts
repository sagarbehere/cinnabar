// [DATA-31] What a child of each task inherits, for the planner (ADR 158): what `tasks_v` would show a task
// just put under it. It is `tasks_v`'s rule worked out in code over rows the schema reads anyway, as
// `ancestorsOf` works out its ancestors: the nearest own value up a chain that reaches the top level, and
// nothing in or below a loop or past MAX_DEPTH ([TREE-08]). A test holds the two equal.
import {
  DATE_GROUPS,
  isDateField,
  isFlagField,
  isIsoDate,
  propertyDateGroup,
  type InheritableField,
  type PropId,
} from '@cinnabar/filter';
import type { Row, SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { dateValueGroup, ownGroupOf, propertyDate } from './date-group';
import { inheritedFieldNames, inheritedFieldsOf } from './inherited-fields';
import { storedValues } from './stored-values';
import { MAX_DEPTH } from './tree';

/**
 * [TREE-08] The tasks a child of `parentId` inherits along, nearest first: the parent and `above`, its ancestors
 * (`ancestorsOf`, `chainUp`); none when the parent's chain is cut off (undefined), or one too long.
 */
export function inheritChain(parentId: string, above: readonly string[] | undefined): readonly string[] {
  return above && above.length < MAX_DEPTH ? [parentId, ...above] : [];
}

/** A property as the lookup reads it. */
interface InheritedProperty {
  id: PropId;
  key: string;
  type: string;
  options: readonly { id: string }[];
  inherited?: boolean | undefined;
}

/** The inherited fields and, for each task, what a child of it inherits (`InvertContext`'s two members). */
export interface InheritedUnder {
  inheritedFields: readonly string[];
  inheritedUnder: (parentId: string) => Readonly<Record<string, unknown>>;
}

/**
 * Builds the lookup from the live tasks (`id` and each inherited built-in's column), their ancestors
 * (`ancestorsOf`), the built-in fields switched on, and the properties; it reads each inherited property's
 * own values (`storedValues`). A child of a task gets, for each field, the nearest own value of the task
 * and its ancestors; a yes/no field false where none is set.
 */
export async function inheritedUnderOf(
  ctx: CoreContext,
  input: {
    live: readonly Row[];
    ancestors: ReadonlyMap<string, readonly string[]>;
    inherited: readonly InheritableField[];
    properties: readonly InheritedProperty[];
  },
): Promise<InheritedUnder> {
  const { own, instants, atOf } = await ownValuesOf(ctx, input);
  const flags = new Set(inheritedFieldNames(input, { flags: true }));
  const fields = inheritedFieldNames(input);
  const memo = new Map<string, Readonly<Record<string, unknown>>>();
  const under = (parentId: string) => {
    const known = memo.get(parentId);
    if (known) return known;
    const chain = inheritChain(parentId, input.ancestors.get(parentId));
    const passed: Record<string, unknown> = {};
    for (const f of fields) {
      const holder = chain.find((id) => own.get(f)?.has(id));
      passed[f] = holder === undefined ? (flags.has(f) ? false : null) : own.get(f)?.get(holder);
      const at = atOf.get(f);
      // arch-exception(date-group-write): the values a branch passes down, read by its children's evaluation, never written (R-473)
      if (at !== undefined) passed[at] = holder === undefined ? null : (instants.get(f)?.get(holder) ?? null);
    }
    memo.set(parentId, passed);
    return passed;
  };
  return { inheritedFields: fields, inheritedUnder: under };
}

/**
 * Each inherited field's own values, by task (`own`), and for a date with a fixed time, the column of its instant
 * (`atOf`) and each task's instant (`instants`): what the walk up a chain takes from the nearest task that holds one.
 */
async function ownValuesOf(
  ctx: CoreContext,
  input: { live: readonly Row[]; inherited: readonly InheritableField[]; properties: readonly InheritedProperty[] },
): Promise<{
  own: Map<string, ReadonlyMap<string, unknown>>;
  instants: Map<string, ReadonlyMap<string, string>>;
  atOf: Map<string, string>;
}> {
  const { builtin, properties: props } = inheritedFieldsOf(input);
  const own = new Map<string, ReadonlyMap<string, unknown>>(); // field → task → own value
  for (const f of builtin) {
    // R-380: an own value as tasks_v reads it: a date that isn't one ([DATA-43]) is none, so the walk takes the ancestor's.
    const readable = (v: unknown) => v != null && (!isDateField(f) || isIsoDate(v));
    own.set(
      f,
      new Map(
        input.live.flatMap((t) =>
          !readable(t[f]) ? [] : [[String(t.id), isFlagField(f) ? t[f] === 1 : (t[f] as SqlValue)]],
        ),
      ),
    );
  }
  // [DATA-48] Each inherited fixed date's instant, from the task its date comes from: where its group reads ([DATA-50]).
  const instants = new Map<string, ReadonlyMap<string, string>>(); // the date's field → task → instant
  const atOf = new Map<string, string>(); // a fixed date's field → its instant's column
  for (const f of builtin) {
    if (!isDateField(f)) continue;
    const g = DATE_GROUPS[f];
    if (!('at' in g)) continue;
    atOf.set(f, g.at);
    instants.set(
      f,
      new Map(input.live.flatMap((t) => (ownGroupOf(f, t).time === null ? [] : [[String(t.id), t[g.at] as string]]))),
    );
  }
  for (const p of props) {
    const values = await storedValues(ctx, p, { liveTasks: true });
    if (p.type !== 'date') {
      own.set(p.key, new Map(values.map((v) => [v.task, v.value])));
      continue;
    }
    // [PROP-27] A date property passes its date, and its instant where its time reads, as tasks_v reads the value it carries.
    own.set(p.key, new Map(values.map((v) => [v.task, propertyDate(v.value)])));
    atOf.set(p.key, propertyDateGroup(p.key).at);
    instants.set(
      p.key,
      new Map(
        values.flatMap((v) =>
          dateValueGroup(v.value).time === null ? [] : [[v.task, (v.value as { at: string }).at]],
        ),
      ),
    );
  }
  return { own, instants, atOf };
}
