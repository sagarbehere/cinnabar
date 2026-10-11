// The one way to write "1 task", "3 tasks" (R-13): wording is core's, so every device says it alike.

/** `n` with the word for one or for many: `plural(3, 'task', 'tasks')` is "3 tasks". */
export const plural = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;
