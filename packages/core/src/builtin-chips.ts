// [PROP-13] ADR 190, ADR 201, ADR 204: the built-in fields a row can show as a chip (Notes, Repeats and the dates), read for the schema. Apart from `view-chips.ts`,
// which reads the schema's properties, so the schema's loader can import this without a cycle.
import { CHIP_FIELDS, type ChipField } from '@cinnabar/filter';
import type { CoreContext } from './context';
import { builtinChipDefaults } from './settings';

/**
 * [PROP-13] ADR 190: a built-in field a row can show as a chip (Notes), shaped as the chips' property so the chip lists
 * hold it beside the properties: `builtin` says how it is drawn.
 */
export interface BuiltinChip {
  key: ChipField;
  name: string;
  type: 'long_text' | 'date' | 'boolean';
  show_as_chip: boolean;
  /** How it is drawn: an icon (Notes, Repeats), or the date (ADR 201). */
  builtin: 'icon' | 'date';
}

/** [PROP-13] ADR 190: the chip-able built-ins, from the catalogue, each a default chip or not by its setting. */
export async function builtinChips(ctx: CoreContext): Promise<BuiltinChip[]> {
  const byDefault = new Map((await builtinChipDefaults(ctx)).map((d) => [d.field, d.byDefault]));
  return CHIP_FIELDS.map((f) => ({
    key: f.name,
    name: f.label,
    type: f.type,
    show_as_chip: byDefault.get(f.name) ?? f.chip.byDefault,
    builtin: f.chip.look,
  }));
}
