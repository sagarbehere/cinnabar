// The one way to write "1 task", "3 tasks" (R-13): wording is core's, so every device says it alike.

/** The word for one or for many, without the number: `pluralForm(2, 'This view uses', 'These views use')`. */
export const pluralForm = (n: number, one: string, many: string): string => (n === 1 ? one : many);

/** `n` with the word for one or for many: `plural(3, 'task', 'tasks')` is "3 tasks". */
export const plural = (n: number, one: string, many: string): string => `${n} ${pluralForm(n, one, many)}`;
