// [UI-59] Reading what is typed into the quick filter (ADR 030).
import {
  isAll,
  normalizeTag,
  parseFilter,
  readConditionValue,
  type Filter,
  type SchemaContext,
} from '@cinnabar/filter';
import { NEW_VIEW, type View } from './views';

export type QuickFilterReading =
  | { kind: 'empty' }
  | { kind: 'filter'; filter: Filter }
  /** Plain words: a case-insensitive title search; `date` when the words alone name a date or a span ([FILT-28]). */
  | { kind: 'title'; filter: Filter; words: string; date: boolean }
  /** Looks like a filter but doesn't parse yet: keep showing the last one that did. */
  | { kind: 'incomplete'; error: string };

/** The filter language's symbols: text with any of them is meant as a filter, not as words. */
const FILTER_SYMBOLS = /[&|()!#:<>=≤≥≠"]/;

export function readQuickFilter(text: string, ctx: SchemaContext): QuickFilterReading {
  const trimmed = text.trim();
  if (!trimmed) return { kind: 'empty' };
  const parsed = parseFilter(trimmed, ctx);
  // A lone `#` is a comment, which matches everything: a tag still being typed, not a filter.
  const nothing = parsed.ok && isAll(parsed.filter) && parsed.filter.all.length === 0;
  if (parsed.ok && !nothing) return { kind: 'filter', filter: parsed.filter };
  if (!parsed.ok && !FILTER_SYMBOLS.test(trimmed))
    return {
      kind: 'title',
      filter: { field: 'title', op: 'contains', value: trimmed },
      words: trimmed,
      date: readConditionValue(ctx, 'do_date', 'eq', trimmed).ok, // `today`, `fri`, `this week`: a value, not a filter
    };
  return { kind: 'incomplete', error: parsed.ok ? 'Type a tag name after #.' : parsed.error.message };
}

/** [UI-59] The bar's note on the typed text, and whether it offers *Syntax* beside it: text that isn't a filter yet. */
export interface QuickFilterNote {
  readonly text: string;
  readonly offersSyntax: boolean;
}

/**
 * [UI-59] What the bar says about the typed text, on its line under the bar: "Titles containing “call mum”", why it is
 * "Not a filter yet: Unknown field "colour"." (the parser's message, [UI-86]) with *Syntax* offered, or nothing;
 * [FILT-28] words that name a date say how to filter by it: "Titles containing “today”; for the do date, type do = today".
 */
export function quickFilterNote(r: QuickFilterReading): QuickFilterNote | null {
  if (r.kind === 'title')
    return {
      text: r.date
        ? `Titles containing “${r.words}”; for the do date, type do = ${r.words}`
        : `Titles containing “${r.words}”`,
      offersSyntax: false,
    };
  return r.kind === 'incomplete' ? { text: `Not a filter yet: ${r.error}`, offersSyntax: true } : null;
}

/** [UI-59] The open view's filter narrowed by the quick filter's, or the view's alone: what the list shows. */
export const narrowed = (viewFilter: Filter, applied: Filter | null): Filter =>
  applied ? { all: [viewFilter, applied] } : viewFilter;

/** [UI-59] "Save as view": the new view's name ("<view> · <typed text>"), its filter (the view's and the typed one), no drop rules, and in the sidebar ([VIEW-16]); the open view's display settings come with it. */
export interface QuickViewStart {
  from: View;
  name: string;
  filter: Filter;
  drop_rules: [];
  pinned: boolean;
}
export const savedQuickView = (from: View, quick: { text: string; applied: Filter }): QuickViewStart => ({
  from,
  name: `${from.name} · ${quick.text.trim()}`,
  filter: narrowed(from.filter, quick.applied),
  drop_rules: [],
  pinned: NEW_VIEW.pinned,
});

/** [UI-66] A tag's tasks, as the quick filter holds them: the node the parser makes of `#work`, the tag normalised as it does. */
export const tagFilter = (tag: string): Filter => ({ field: 'tags', op: 'contains', value: normalizeTag(tag) });
