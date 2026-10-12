// [UI-59] Reading what is typed into the quick filter (ADR 030).
import { parseFilter, type Filter, type SchemaContext } from '@cinnabar/filter';

export type QuickFilterReading =
  | { kind: 'empty' }
  | { kind: 'filter'; filter: Filter }
  /** Plain words: a case-insensitive title search. */
  | { kind: 'title'; filter: Filter; words: string }
  /** Looks like a filter but doesn't parse yet: keep showing the last one that did. */
  | { kind: 'incomplete'; error: string };

/** The filter language's symbols: text with any of them is meant as a filter, not as words. */
const FILTER_SYMBOLS = /[&|()!#:<>=≤≥≠"]/;

export function readQuickFilter(text: string, ctx: SchemaContext): QuickFilterReading {
  const trimmed = text.trim();
  if (!trimmed) return { kind: 'empty' };
  const parsed = parseFilter(trimmed, ctx);
  // A lone `#` is a comment, which matches everything: a tag still being typed, not a filter.
  const nothing = parsed.ok && JSON.stringify(parsed.filter) === '{"all":[]}' && !/^all tasks$/i.test(trimmed);
  if (parsed.ok && !nothing) return { kind: 'filter', filter: parsed.filter };
  if (!parsed.ok && !FILTER_SYMBOLS.test(trimmed)) return { kind: 'title', filter: { field: 'title', op: 'contains', value: trimmed }, words: trimmed };
  return { kind: 'incomplete', error: parsed.ok ? 'Type a tag name after #.' : parsed.error.message };
}

/** [UI-59] What the bar says about the typed text: "Titles containing “call mum”", "Not a filter yet", or nothing. */
export function quickFilterNote(r: QuickFilterReading): string | null {
  if (r.kind === 'title') return `Titles containing “${r.words}”`;
  return r.kind === 'incomplete' ? 'Not a filter yet' : null;
}
