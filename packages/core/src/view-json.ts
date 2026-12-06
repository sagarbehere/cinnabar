// A view's stored JSON columns ([PROP-12]): the form each must have for the view's readers to take it, and the words a
// problem names each by.
import { isFilter, isRecord } from '@cinnabar/filter';
import { parsedJson, unreadableText } from './json';

/** A view's JSON columns, with the words a problem names each by. */
const VIEW_JSON_WORDS = {
  filter: 'filter',
  layout_opts: 'layout options',
  sort: 'sort',
  group_by: 'grouping',
  chip_props: 'chips',
  drop_rules: 'drop rules',
} as const;
export type ViewJsonColumn = keyof typeof VIEW_JSON_WORDS;
export const VIEW_JSON_COLUMNS = Object.keys(VIEW_JSON_WORDS) as ViewJsonColumn[];

/** What a view says of a JSON column it couldn't read, naming the column in its words. */
export const unreadableColumnText = (column: ViewJsonColumn): string => unreadableText(VIEW_JSON_WORDS[column]);

/**
 * [PROP-12] B-04: the form each JSON column must have for a view's readers to take it. A sort and a grouping are
 * read by their own readers, which take anything (`sortingOf`, `groupingOf`); a rule's field, action and value
 * are `ruleProblem`'s, once it is a rule.
 */
const VIEW_JSON_FORMS: Record<ViewJsonColumn, (v: unknown) => boolean> = {
  filter: isFilter,
  layout_opts: isRecord,
  sort: () => true,
  group_by: () => true,
  chip_props: (v) => Array.isArray(v) && v.every((k) => typeof k === 'string'),
  drop_rules: (v) =>
    Array.isArray(v) && v.every((r) => isRecord(r) && typeof r.field === 'string' && typeof r.action === 'string'),
};

/** ADR 250 decision 11: whether a parsed value has a JSON column's form, for a check of values already parsed. */
export const hasViewJsonForm = (column: ViewJsonColumn, v: unknown): boolean => VIEW_JSON_FORMS[column](v);

/**
 * [PROP-12] ADR 124 decision 6: a view's stored JSON column as its readers can take it, or why not: text that isn't
 * JSON, or JSON not of the column's form. The view's reader and an import's check both ask it (B-04).
 */
export function readViewJson(column: ViewJsonColumn, raw: string): { value: unknown } | { problem: string } {
  const read = parsedJson(raw);
  return read && VIEW_JSON_FORMS[column](read.value) ? read : { problem: unreadableColumnText(column) };
}
