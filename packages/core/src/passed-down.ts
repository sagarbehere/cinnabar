// What a parent passes down to its children, as stored now ([DATA-31]): each inherited field's value, a date whole.
import { DATE_GROUPS, isDateField } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { inheritedFieldNames } from './inherited-fields';
import { inheritChain } from './inherited-under';
import { decodedTasksOf, type Schema } from './query';

/**
 * [DATA-31] What a child of `parentId` inherits, as stored now: its parent's values of the inherited fields
 * (`tasks_v`); nothing at the top level. The writers read it when they write; the planner has the schema's
 * `inheritedUnder`, the same rule (ADR 158).
 */
export async function passedDown(
  ctx: CoreContext,
  schema: Schema,
  parentId: string | null,
): Promise<Record<string, unknown>> {
  return (await passedDownAll(ctx, schema, [parentId])).get(parentId) ?? {};
}

/** `passedDown` of each of `parentIds`, read in one scoped `tasks_v` query per `IN_CHUNK` (B-99), by parent; none for the top level. */
export async function passedDownAll(
  ctx: CoreContext,
  schema: Schema,
  parentIds: readonly (string | null)[],
): Promise<Map<string | null, Record<string, unknown>>> {
  const ids = [...new Set(parentIds.filter((p): p is string => p !== null))];
  const out = new Map<string | null, Record<string, unknown>>();
  for (const parent of await decodedTasksOf(ctx, schema, ids)) {
    // A child of a task in or below a loop, or past MAX_DEPTH, inherits nothing ([TREE-08]): `inheritChain`'s cut (review F1 of e548a94).
    const inherits = inheritChain(parent.id, parent.ancestor_ids).length > 0;
    // R-431: an inherited date comes whole, its time, zone and instant with it, as `tasks_v` carries it down
    const columns = (f: string) => (isDateField(f) ? [f, ...Object.values(DATE_GROUPS[f])] : [f]);
    out.set(
      parent.id,
      inherits
        ? Object.fromEntries(
            inheritedFieldNames(schema)
              .flatMap(columns)
              .map((c) => [c, parent[c] ?? null]),
          )
        : {},
    );
  }
  return out;
}
