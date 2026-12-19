// [FILT-17] [DATA-06] [DATA-69] A task column whose values are a fixed set of words (filter's `fixedWords`: a status, a
// kind), read with a default: none, or a word this version doesn't know (another version's, or a damaged one), reads as
// the default (ADR 113, ADR 260 decision 14), and no repair writes over it (ADR 251). One rule for every such column, its
// readers and its write check; `status.ts` and `task-kind.ts` name their instances and keep what is their own.
import {
  builtinName,
  fixedWords,
  literalProblem,
  quoteLiteral,
  type FixedWord,
  type FixedWordsType,
} from '@cinnabar/filter';

/** A fixed-words column's readers and write check. */
export interface FixedColumn<W extends string> {
  /** SQL: whether a `task` row's value reads as `word`. */
  is: (word: W, alias?: string) => string;
  /** SQL: the value as read, for a projection (`tasks_v`). */
  read: (alias?: string) => string;
  /** A raw row's value, as read. */
  of: (stored: unknown) => W;
  /** ADR 250 decision 11: whether a stored value is one this version knows; none reads as the default, as always. */
  known: (stored: unknown) => boolean;
  /** What a value written or imported needs ("Status needs open or done."), or null when it can hold it. */
  problem: (v: string | null) => string | null;
}

/**
 * The column of the field `type` names (a fixed-words type is its field's own), `unset` its value as read with none
 * stored. `noneWritten`: whether a write may store none (a task's kind, decision 14) or must name a word (a status).
 */
function fixedColumn<T extends FixedWordsType>(
  type: T,
  unset: FixedWord<T>,
  noneWritten: boolean,
): FixedColumn<FixedWord<T>> {
  const words = fixedWords(type) as readonly FixedWord<T>[];
  const others = words.filter((w) => w !== unset);
  const col = (alias?: string) => (alias ? `${alias}.${type}` : type);
  const needs = `${builtinName(type)} needs ${literalProblem(type, null)}.`;
  return {
    is: (word, alias) =>
      word === unset
        ? others.map((w) => `${col(alias)} IS NOT ${quoteLiteral(w)}`).join(' AND ')
        : `${col(alias)} IS ${quoteLiteral(word)}`,
    read: (alias) =>
      `CASE ${others.map((w) => `WHEN ${col(alias)} IS ${quoteLiteral(w)} THEN ${quoteLiteral(w)}`).join(' ')} ELSE ${quoteLiteral(unset)} END`,
    of: (stored) => words.find((w) => w === stored) ?? unset,
    known: (stored) => stored === null || words.some((w) => w === stored),
    problem: (v) => (v === null ? (noneWritten ? null : needs) : literalProblem(type, v) === null ? null : needs),
  };
}

/** Every fixed-words column, keyed by its type: a new fixed-words field doesn't compile until it is one line here. */
export const FIXED_COLUMNS: { readonly [T in FixedWordsType]: FixedColumn<FixedWord<T>> } = {
  status: fixedColumn('status', 'open', false),
  kind: fixedColumn('kind', 'task', true),
};
