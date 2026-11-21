// [DATA-31] The fields a subtask inherits (R-131): one list, read by the projection, a new task's planning row,
// the planner's lookup and a move. It imports only filter, so each of them can.
import { isFlagField, type InheritableField } from '@cinnabar/filter';

/** A property as the inherited fields read it. */
interface InheritingProperty {
  key: string;
  type: string;
  inherited?: boolean | undefined;
}

/**
 * [DATA-31] The fields a subtask inherits: the built-ins switched on, then the properties marked inherited; with
 * `flags`, only the yes/no ones ([TREE-15]'s, which a move rebases).
 */
export function inheritedFieldsOf<P extends InheritingProperty>(
  schema: { inherited: readonly InheritableField[]; properties: readonly P[] },
  o: { flags?: boolean } = {},
): { builtin: InheritableField[]; properties: P[] } {
  return {
    builtin: schema.inherited.filter((f) => !o.flags || isFlagField(f)),
    properties: schema.properties.filter((p) => p.inherited && (!o.flags || p.type === 'boolean')),
  };
}

/** [DATA-31] `inheritedFieldsOf`'s fields by name: a built-in's name, a property's key. */
export function inheritedFieldNames(
  schema: { inherited: readonly InheritableField[]; properties: readonly InheritingProperty[] },
  o: { flags?: boolean } = {},
): string[] {
  const { builtin, properties } = inheritedFieldsOf(schema, o);
  return [...builtin, ...properties.map((p) => p.key)];
}
