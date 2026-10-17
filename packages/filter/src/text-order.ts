// [TREE-05] [VIEW-11] [VIEW-18] Plain order, the one comparison of stored values in code (R-60).

/**
 * Plain order, as SQLite compares two values of one type: text by character ("Zz" before "a0";
 * localeCompare gets that wrong), numbers by value. Every sort of order keys, ids, dates, tags, JSON keys
 * or a view's sort values in code compares with it (signature `hand-written-ordinal`).
 */
export const ordinal = <T extends string | number>(a: T, b: T): number => (a < b ? -1 : a > b ? 1 : 0);
