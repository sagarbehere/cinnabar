// [DATA-31] What a child of each task inherits, for the planner (ADR 158): what `tasks_v` would show a task
// just put under it. It is `tasks_v`'s rule worked out in code over rows the schema reads anyway, as
// `ancestorsOf` works out its ancestors: the nearest own value up a chain that reaches the top level, and
// nothing in or below a loop or past MAX_DEPTH ([TREE-08]). A test holds the two equal.
import { isDateField, isFlagField, isIsoDate, type InheritableField, type PropId } from '@cinnabar/filter';
import type { SqlValue } from '@cinnabar/storage/adapter';
import type { CoreContext } from './context';
import { inheritedFieldNames, inheritedFieldsOf } from './inherited-fields';
import { storedValues } from './stored-values';
import { MAX_DEPTH } from './tree';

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
  input: { live: readonly Record<string, unknown>[]; ancestors: ReadonlyMap<string, readonly string[]>; inherited: readonly InheritableField[]; properties: readonly InheritedProperty[] },
): Promise<InheritedUnder> {
  const { builtin, properties: props } = inheritedFieldsOf(input);
  const own = new Map<string, ReadonlyMap<string, unknown>>(); // field → task → own value
  for (const f of builtin) {
    // R-380: an own value as tasks_v reads it: a date that isn't one ([DATA-43]) is none, so the walk takes the ancestor's.
    const readable = (v: unknown) => v != null && (!isDateField(f) || isIsoDate(v));
    own.set(f, new Map(input.live.flatMap((t) => (!readable(t[f]) ? [] : [[String(t.id), isFlagField(f) ? t[f] === 1 : (t[f] as SqlValue)]]))));
  }
  for (const p of props) own.set(p.key, new Map((await storedValues(ctx, p, { liveTasks: true })).map((v) => [v.task, v.value])));
  const flags = new Set(inheritedFieldNames(input, { flags: true }));
  const fields = inheritedFieldNames(input);
  const memo = new Map<string, Readonly<Record<string, unknown>>>();
  const under = (parentId: string) => {
    const known = memo.get(parentId);
    if (known) return known;
    const above = input.ancestors.get(parentId);
    // The child's chain is the parent's and the parent: none when the parent's is cut off, or one too long.
    const chain = above && above.length < MAX_DEPTH ? [parentId, ...above] : [];
    const passed = Object.fromEntries(fields.map((f) => {
      const holder = chain.find((id) => own.get(f)?.has(id));
      return [f, holder === undefined ? (flags.has(f) ? false : null) : own.get(f)?.get(holder)];
    }));
    memo.set(parentId, passed);
    return passed;
  };
  return { inheritedFields: fields, inheritedUnder: under };
}
