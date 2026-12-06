// Which chips a view's rows show ([PROP-13], [PROP-14], ADR 100): the default chips, which follow the
// properties' "Show as a chip by default" live, or the chips chosen for the view. The one place that decides.
import type { BuiltinChip } from './builtin-chips';
import { listText, pluralForm } from './plural';
import { findPropertyByKey, type PropertyDef } from './query';

/** What the chip lists hold: a property, or a built-in field (ADR 190), drawn as an icon or a date (`builtin`, ADR 201). */
type ChipItem = { key: string; show_as_chip: boolean; builtin?: 'icon' | 'date' | undefined };

export type ChipsMode = 'default' | 'chosen';

/** [PROP-14] What a stored `chips` value means: anything but `chosen` is the default chips (a tolerant reader). */
export const chipsModeOf = (stored: unknown): ChipsMode => (stored === 'chosen' ? 'chosen' : 'default');

/** ADR 250 decision 11: whether a stored `chips` is one this version knows; absent reads as the default chips. */
export const knownChipsMode = (stored: unknown): boolean =>
  stored === null || stored === 'default' || stored === 'chosen';

/**
 * [PROP-13] The default chips: the built-ins marked, then the properties marked "Show as a chip by default", in Settings
 * order (ADR 190 decision 3); the dates last, in the catalogue's order, Do, Due, Deadline (ADR 201 decision 3).
 */
const defaultChips = <P extends ChipItem, B extends ChipItem>(
  properties: readonly P[],
  builtins: readonly B[],
): (P | B)[] => chipOrder(properties, builtins).filter((p) => p.show_as_chip);

/** [PROP-13] ADR 190, ADR 201 decision 3: the order of the chips on offer: the built-ins but the dates, the properties, then the dates. */
const chipOrder = <P extends ChipItem, B extends ChipItem>(
  properties: readonly P[],
  builtins: readonly B[],
): (P | B)[] => [
  ...builtins.filter((b) => b.builtin !== 'date'),
  ...properties,
  ...builtins.filter((b) => b.builtin === 'date'),
];

/**
 * [PROP-14] The chips a view's rows show, in order: properties and built-ins (ADR 190); a chosen key the schema no
 * longer has, or that names neither, is left out.
 */
export function viewChips<P extends ChipItem, B extends ChipItem>(
  view: { chips: ChipsMode; chip_props: readonly string[] },
  properties: readonly P[],
  builtins: readonly B[],
): (P | B)[] {
  if (view.chips === 'default') return defaultChips(properties, builtins);
  return view.chip_props.flatMap(
    (k) => builtins.find((b) => b.key === k) ?? findPropertyByKey({ properties }, k, { flagged: false }) ?? [],
  ); // the owner (R-236)
}

/** [UI-21] The chips the view editor offers, in the default chips' order (`chipOrder`), each saying whether it is a default chip. */
export const chipChoices = (
  properties: readonly Pick<PropertyDef, 'key' | 'name' | 'show_as_chip'>[],
  builtins: readonly Pick<BuiltinChip, 'key' | 'name' | 'show_as_chip' | 'builtin'>[],
): { key: string; name: string; byDefault: boolean }[] =>
  chipOrder(properties, builtins).map((p) => ({ key: p.key, name: p.name, byDefault: p.show_as_chip }));

/** The views named in full before "and N more". */
const NAMED_VIEWS = 4;

/** "The Deep work and Errands views", "The Deep work, Errands, Calls and 4 more views". */
function viewsPhrase(names: readonly string[]): string {
  const shown =
    names.length > NAMED_VIEWS
      ? [...names.slice(0, NAMED_VIEWS - 1), `${names.length - NAMED_VIEWS + 1} more`]
      : [...names];
  return `The ${listText(shown)} ${pluralForm(names.length, 'view', 'views')}`;
}

/**
 * [PROP-13] Settings → Properties' note under "Show as a chip by default" (ADR 100 decision 5): what the
 * setting does, naming the views that choose their own chips (`chosenViews`, in sidebar order).
 */
export function chipDefaultNote(
  property: { name: string; show_as_chip: boolean },
  chosenViews: readonly string[],
): string {
  const { name } = property;
  if (!chosenViews.length) {
    const what = property.show_as_chip
      ? `${name} appears as a chip on tasks in every view.`
      : `No view shows ${name} as a chip.`;
    return `${what} (A view can choose its own chips in its editor.)`;
  }
  const what = property.show_as_chip
    ? `${name} appears as a chip on tasks in every view that uses the default chips.`
    : `Views that use the default chips don’t show ${name}.`;
  const one = chosenViews.length === 1;
  return `${what} ${viewsPhrase(chosenViews)} ${one ? 'chooses its' : 'choose their'} own chips, so this setting doesn’t change ${one ? 'it' : 'them'}.`;
}
