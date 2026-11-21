// B-51: grouping a list by a key in one pass. Copying a group's array for each item it gains (`[...group, item]`)
// costs the square of the group's size: 157 ms of Upcoming's first open at 10,000 tasks (signature `quadratic-group`).

/** `items` by `keyOf`, keys in the order first seen, each group's `valueOf`s in the items' order. */
export function groupBy<T, K, V = T>(
  items: Iterable<T>,
  keyOf: (item: T) => K,
  valueOf: (item: T) => V = (item) => item as unknown as V,
): Map<K, V[]> {
  const groups = new Map<K, V[]>();
  for (const item of items) {
    const key = keyOf(item);
    const group = groups.get(key);
    if (group) group.push(valueOf(item));
    else groups.set(key, [valueOf(item)]);
  }
  return groups;
}
