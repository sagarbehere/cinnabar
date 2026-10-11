// [CMD-34] The tag picker's list for what's typed (ADR 038): core's `tagChoices` (existing tags best
// match first, "Create" last; several words become one "Add" item) as picker items.
import { tagChoices } from '@cinnabar/core';
import { tagProblem } from '@cinnabar/filter';
import type { PickerItem } from './picker';

/**
 * The picker's items. `tags`: every existing tag; `checked`: the ones every selected task has.
 * Values: `tag:<tag>` toggles one tag ([CMD-25]); `add:<JSON list>` adds several.
 */
export function tagPickerItems(query: string, tags: readonly string[], checked: ReadonlySet<string>): PickerItem[] {
  const item = (t: string): PickerItem => {
    const problem = tagProblem(t); // a tag made before [DATA-38]
    return { value: `tag:${t}`, label: `#${t}`, checked: checked.has(t), ...(problem ? { hint: `contains ${problem}` } : {}) };
  };
  const choices = tagChoices(query, tags);
  if (choices.kind === 'invalid') return [{ value: 'invalid', label: `A tag can’t contain ${choices.problem}`, disabled: true }];
  if (choices.kind === 'add') return [{ value: `add:${JSON.stringify(choices.tags)}`, label: `Add ${choices.tags.map((t) => `#${t}`).join(' ')}` }];
  return [...choices.tags.map(item), ...(choices.create ? [{ value: `tag:${choices.create}`, label: `Create #${choices.create}` }] : [])];
}
