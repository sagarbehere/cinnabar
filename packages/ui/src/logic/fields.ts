// How the panes and Settings name the built-in fields (ADR 068, Q12): every name comes from the
// field catalogue (`BUILTIN_FIELDS` in packages/filter), never from a list kept here.
import { notAValue, parseValue, quickMarker, type PropertyDef } from '@cinnabar/core';
import {
  builtinField,
  builtinName,
  formatDuration,
  SETTINGS_FIELDS,
  isChipField,
  isInheritableField,
  typeLabel,
  type ChipField,
  type InheritableField,
  type SettingsField,
} from '@cinnabar/filter';
import type { PickerItem, PickValue } from './picker';

/** A pane row's words, for every row the panes show. */
export interface PaneText {
  /** The row's label: the short one for a built-in ("Due"). */
  row: string;
  /** The control's tooltip ("Due date"). */
  title: string;
  /** No value: "Add due date". */
  empty: string;
  /** [UI-51] Several tasks with different values. */
  mixed: string;
}

/** A pane row's words, a built-in field's by its name or a property's by its name as shown (R-156: built here, nowhere else). */
export function paneText(field: string | { name: string }): PaneText {
  const [row, label] =
    typeof field === 'string' ? [builtinName(field, 'shortLabel'), builtinName(field)] : [field.name, field.name];
  return { row, title: label, empty: `Add ${label.toLowerCase()}`, mixed: 'Mixed' };
}

/** [PROP-04] Why a built-in field's name and type can't change: the app depends on them (ADR 206). */
export const LOCKED_TEXT = 'Built-in fields can’t be renamed, retyped or deleted';

/** [PROP-04] A built-in field as Settings → Properties shows it: its row, and its panel (ADR 206). */
export interface BuiltinPropertyRow {
  /** Its name in the catalogue: what selects it. */
  id: SettingsField;
  name: string;
  typeText: string;
  /** How a filter names it: its key. */
  key: string;
  /** [CMD-37] Its quick-entry marker, where it has one. */
  marker?: string;
  field?: InheritableField;
  chip?: ChipField;
}

/** [PROP-04] [PROP-17] Settings → Properties' built-in rows: name, type, key and marker, the field when it can be inherited, the chip field when it can be one. */
export const builtinPropertyRows = (): BuiltinPropertyRow[] =>
  SETTINGS_FIELDS.flatMap((id) => {
    const f = builtinField(id);
    return f ? [{ id, f, marker: quickMarker(id) }] : [];
  }).map(({ id, f, marker }) => ({
    id,
    name: f.label,
    typeText: typeLabel(f.type, 'hint'),
    key: f.alias,
    ...(marker ? { marker } : {}), // [CMD-37] as quick entry reads it
    ...(isInheritableField(f.name) ? { field: f.name } : {}),
    ...(isChipField(f.name) ? { chip: f.name } : {}), // [PROP-13] ADR 190
  }));

/** [UI-05] [UI-51] A property edited in a box of several lines, under its label: the panes' editor and its row ask here. */
export const isMultiline = (type: PropertyDef['type']): boolean => type === 'long_text';

/** What text typed in the property picker offers ([PROP-20], [PROP-21]): "Set to …" when it reads as a value of the type, else a disabled "Not a …" (it must never clear the value). */
export function typedValueItems(
  p: Pick<PropertyDef, 'type' | 'options'>,
  text: string,
): PickerItem<Extract<PickValue, { kind: 'set' }>>[] {
  const t = text.trim();
  if (!t) return [];
  const v = parseValue(p, t);
  if (v === undefined) {
    const { text: label, example } = notAValue(p.type);
    return [{ note: true, label, ...(example ? { hint: example } : {}) }];
  }
  return [
    {
      pick: { kind: 'set', text: t },
      label: p.type === 'duration' ? `Set to ${formatDuration(v as number)}` : `Set to “${t}”`,
    },
  ];
}
