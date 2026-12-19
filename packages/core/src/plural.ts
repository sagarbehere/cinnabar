// The one way to write "1 task", "3 tasks" (R-13): wording is core's, so every device says it alike.

/** The word for one or for many, without the number: `pluralForm(2, 'This view uses', 'These views use')`. */
export const pluralForm = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** Items joined as a sentence lists them: "a", "a and b", "a, b and c" (`word` "or" for a choice). */
export const listText = (items: readonly string[], word: 'and' | 'or' = 'and'): string =>
  items.length > 1 ? `${items.slice(0, -1).join(', ')} ${word} ${items.at(-1) as string}` : (items[0] ?? '');

/** Text with its first letter capitalised, as a sentence or a label starts: "Every Mon". */
export const sentence = <T extends string>(text: T): Capitalize<T> =>
  (text.charAt(0).toUpperCase() + text.slice(1)) as Capitalize<T>;

/** `n` with the word for one or for many: `plural(3, 'task', 'tasks')` is "3 tasks". */
export const plural = <O extends string, M extends string>(n: number, one: O, many: M): `${number} ${O | M}` =>
  `${n} ${n === 1 ? one : many}`;

/** A count with its thousands grouped: "1,234". */
export const grouped = (n: number): string => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
