// What a picker lists (PickerDialog): one item shape for every list built in ui logic and the store (R-07).

export interface PickerItem {
  value: string;
  label: string;
  /** Right-aligned hint, e.g. a shortcut or a date. */
  hint?: string;
  group?: string;
  /** Shown checked (for multi-pick lists such as tags). */
  checked?: boolean;
  /** [CMD-31] Shown only once something is typed that it matches (the palette's views and tasks). */
  searchOnly?: boolean;
  /** Shown but can't be picked (e.g. why the typed text can't be a tag, [CMD-34]). */
  disabled?: boolean;
}

export interface PickerListOptions {
  /** Items computed from the query (e.g. a parsed date), shown first. */
  extra?: ((query: string) => PickerItem[]) | undefined;
  /** The whole list for a query, in order, instead of `items` narrowed by it ([CMD-34]: the tag picker ranks its own). */
  search?: ((query: string) => PickerItem[]) | undefined;
  /** Maximum items shown in each group ([CMD-31]: one group can't crowd out another). */
  limit: number;
}

const normalize = (s: string) => s.toLowerCase();

/** [CMD-13] What a combobox shows for a query, in order: the label or hint contains it; `searchOnly` items only once typed. */
export function pickerList(items: readonly PickerItem[], query: string, o: PickerListOptions): PickerItem[] {
  if (o.search) return o.search(query).slice(0, o.limit);
  const q = normalize(query.trim());
  const matches = q ? items.filter((i) => normalize(i.label).includes(q) || normalize(i.hint ?? '').includes(q)) : items.filter((i) => !i.searchOnly);
  const perGroup = new Map<string, number>();
  return [...(o.extra?.(query) ?? []), ...matches].filter((i) => {
    const n = (perGroup.get(i.group ?? '') ?? 0) + 1;
    perGroup.set(i.group ?? '', n);
    return n <= o.limit;
  });
}

/** The list in groups, each where its first item is. */
export function pickerGroups(list: readonly PickerItem[]): { name: string; items: PickerItem[] }[] {
  const out: { name: string; items: PickerItem[] }[] = [];
  for (const item of list) {
    const name = item.group ?? '';
    const g = out.find((x) => x.name === name);
    if (g) g.items.push(item);
    else out.push({ name, items: [item] });
  }
  return out;
}
