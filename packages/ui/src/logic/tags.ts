// [CMD-34] The tag picker's list for what's typed (ADR 038): existing tags first, best match
// first, "Create" last; several words become one "Add" item.
import { splitTags } from '@cinnabar/core';
import { tagProblem } from '@cinnabar/filter';

/** An item of the picker (the shape of PickerDialog's `PickerItem`). */
interface PickerItem {
  value: string;
  label: string;
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
}

/** The existing tags that contain a word: spelt exactly so, then starting with it, then the rest. */
function ranked(word: string, tags: readonly string[]): string[] {
  const has = tags.filter((t) => t.includes(word));
  const rank = (t: string) => (t === word ? 0 : t.startsWith(word) ? 1 : 2);
  return has.sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : a > b ? 1 : 0));
}

/**
 * The picker's items. `tags`: every existing tag; `checked`: the ones every selected task has.
 * Values: `tag:<tag>` toggles one tag ([CMD-25]); `add:<JSON list>` adds several.
 */
export function tagPickerItems(query: string, tags: readonly string[], checked: ReadonlySet<string>): PickerItem[] {
  const words = splitTags(query);
  const item = (t: string): PickerItem => {
    const problem = tagProblem(t); // a tag made before [DATA-38]
    return { value: `tag:${t}`, label: `#${t}`, checked: checked.has(t), ...(problem ? { hint: `contains ${problem}` } : {}) };
  };
  const invalid = (problem: string): PickerItem => ({ value: 'invalid', label: `A tag can’t contain ${problem}`, disabled: true });
  const [word] = words;
  if (word === undefined) return [...tags].sort().map(item);
  if (words.length === 1) {
    const matches = ranked(word, tags);
    if (matches[0] === word) return matches.map(item);
    const problem = tagProblem(word);
    if (problem) return [invalid(problem)];
    return [...matches.map(item), { value: `tag:${word}`, label: `Create #${word}` }];
  }
  const adding: string[] = [];
  for (const w of words) {
    const t = ranked(w, tags)[0];
    const problem = tagProblem(w);
    if (t === undefined && problem) return [invalid(problem)];
    const chosen = t ?? w;
    if (!adding.includes(chosen)) adding.push(chosen);
  }
  return [{ value: `add:${JSON.stringify(adding)}`, label: `Add ${adding.map((t) => `#${t}`).join(' ')}` }];
}
