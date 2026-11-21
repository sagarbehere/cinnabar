// [CMD-34] The tag picker's list for what's typed (ADR 038): core's `tagChoices` (existing tags best
// match first, "Create" last; several words become one "Add" item) as picker items.
import { tagChoices } from '@cinnabar/core';
import type { PickerItem, PickValue } from './picker';

type TagPick = Extract<PickValue, { kind: 'tag' | 'add-tags' }>;

/**
 * The picker's items. `tags`: every existing tag; `checked`: the ones every selected task has.
 * A pick toggles one tag ([CMD-25]) or adds several ([CMD-34]); a tag that can't be one is a note.
 */
export function tagPickerItems(
  query: string,
  tags: readonly string[],
  checked: ReadonlySet<string>,
): PickerItem<TagPick>[] {
  const item = (t: string): PickerItem<TagPick> => ({
    pick: { kind: 'tag', tag: t },
    label: `#${t}`,
    checked: checked.has(t),
  });
  const choices = tagChoices(query, tags);
  if (choices.kind === 'invalid') return [{ note: true, label: `A tag can’t contain ${choices.problem}` }];
  if (choices.kind === 'add')
    return [
      { pick: { kind: 'add-tags', tags: choices.tags }, label: `Add ${choices.tags.map((t) => `#${t}`).join(' ')}` },
    ];
  return [
    ...choices.tags.map(item),
    ...(choices.create
      ? [{ pick: { kind: 'tag', tag: choices.create } as const, label: `Create #${choices.create}` }]
      : []),
  ];
}
