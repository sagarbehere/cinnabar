// How the panes and Settings name the built-in fields (ADR 068, Q12): every name comes from the
// field catalogue (`BUILTIN_FIELDS` in packages/filter), never from a list kept here.
import { valueFromText, type PropertyDef } from '@cinnabar/core';
import { builtinField, builtinName, DATE_FIELDS, FLAG_FIELDS, formatDuration, type FieldType } from '@cinnabar/filter';

/** A pane row's words: the row shows the short label ("Due"), the tooltip the label ("Due date"), an empty value "Add due date". */
export function paneText(field: string): { row: string; title: string; empty: string } {
  const label = builtinName(field);
  return { row: builtinName(field, 'shortLabel'), title: label, empty: `Add ${label.toLowerCase()}` };
}

const TYPE_TEXT: Partial<Record<FieldType, string>> = { text: 'text', long_text: 'long text', status: 'open / done', date: 'date', tags: 'tags', boolean: 'yes / no' };
const LISTED: readonly string[] = ['title', 'notes', 'status', ...DATE_FIELDS, 'tags', ...FLAG_FIELDS];

/** [PROP-04], [PROP-17] Settings → Properties' built-in rows: name, type, and the field when it can be inherited. */
export const builtinPropertyRows = (): { name: string; type: string; field?: string }[] =>
  LISTED.flatMap((n) => builtinField(n) ?? []).map((f) => ({ name: f.label, type: TYPE_TEXT[f.type] ?? f.type, ...(f.inherit ? { field: f.name } : {}) }));

/** What text typed in the property picker offers ([PROP-20], [PROP-21]): "Set to …" when it reads as a value of the type, else a disabled "Not a …" (it must never clear the value). */
export function typedValueItems(p: Pick<PropertyDef, 'type' | 'options'>, text: string): { value: string; label: string; hint?: string; disabled?: true }[] {
  const t = text.trim();
  if (!t) return [];
  const v = valueFromText(p.type, p.options, t);
  if (v === undefined) {
    const kind = p.type === 'duration' ? 'duration' : p.type === 'number' ? 'number' : 'value it can hold';
    return [{ value: 'invalid', label: `Not a ${kind}`, ...(p.type === 'duration' ? { hint: '15m, 1h 30m…' } : {}), disabled: true }];
  }
  return [{ value: `set:${t}`, label: p.type === 'duration' ? `Set to ${formatDuration(v as number)}` : `Set to “${t}”` }];
}
