// How the panes and Settings name the built-in fields (ADR 068, Q12): every name comes from the
// field catalogue (`BUILTIN_FIELDS` in packages/filter), never from a list kept here.
import { builtinField, DATE_FIELDS, FLAG_FIELDS, type FieldType } from '@cinnabar/filter';

/** A pane row's words: the row shows the short label ("Due"), the tooltip the label ("Due date"), an empty value "Add due date". */
export function paneText(field: string): { row: string; title: string; empty: string } {
  const f = builtinField(field);
  const label = f?.label ?? field;
  return { row: f?.shortLabel ?? field, title: label, empty: `Add ${label.toLowerCase()}` };
}

const TYPE_TEXT: Partial<Record<FieldType, string>> = { text: 'text', long_text: 'long text', status: 'open / done', date: 'date', tags: 'tags', boolean: 'yes / no' };
const LISTED: readonly string[] = ['title', 'notes', 'status', ...DATE_FIELDS, 'tags', ...FLAG_FIELDS];

/** [PROP-04], [PROP-17] Settings → Properties' built-in rows: name, type, and the field when it can be inherited. */
export const builtinPropertyRows = (): { name: string; type: string; field?: string }[] =>
  LISTED.flatMap((n) => builtinField(n) ?? []).map((f) => ({ name: f.label, type: TYPE_TEXT[f.type] ?? f.type, ...(f.inherit ? { field: f.name } : {}) }));
