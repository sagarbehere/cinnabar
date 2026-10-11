// [CMD-43] Completion while typing a task (ADR 075, move 3): which fields, tags, options and dates are
// offered for the word at the caret, and in what order; Enter takes the first. ui draws the list, keeps
// the first 12, and words the hints.
import { addDays, shortWeekday, startOfNextWeek, tagProblem } from '@cinnabar/filter';
import type { PropertyDef } from './query';
import { quickFields, type QuickField } from './quick-entry';
import { rankTags, splitTags } from './tags';

export type CompletionItem = {
  /** Unique in the list: `field:<key>`, `tag:<tag>`, `option:<id>`, `date:<words>`. */
  id: string;
  label: string;
  /** What replaces the word. */
  insert: string;
  /** Set on the first item of a group. */
  group?: string;
} & (
  | { kind: 'field'; field: QuickField['kind'] }
  | { kind: 'tag' }
  | { kind: 'option' }
  | { kind: 'date'; date: string }
);

export interface Completion {
  /** The word being completed, [start, end) in characters. */
  start: number;
  end: number;
  items: CompletionItem[];
}

export interface CompletionContext {
  properties: readonly PropertyDef[];
  tags: readonly string[];
  /** Dates are offered after a date field only when given: today (YYYY-MM-DD) and the week start ([DATA-27], 1 = Monday … 7 = Sunday). */
  dates?: { today: string; weekStart: number } | undefined;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** [CMD-34] Tags for a word: existing ones best match first, then "Create #…" unless one is spelt so or it can't be a tag. */
function tagItems(query: string, tags: readonly string[], prefix: string): CompletionItem[] {
  const words = splitTags(query);
  const item = (t: string, label = `#${t}`): CompletionItem => ({ kind: 'tag', id: `tag:${t}`, label, insert: `${prefix}${t} ` });
  const [word] = words;
  if (words.length > 1) return [];
  if (word === undefined) return [...tags].sort().map((t) => item(t));
  const ranked = rankTags(word, tags);
  if (ranked[0] === word) return ranked.map((t) => item(t));
  if (tagProblem(word)) return []; // the picker says why; completion offers nothing
  return [...ranked.map((t) => item(t)), item(word, `Create #${word}`)];
}

/** The fields after `/`, by name or alias; the first property starts the group "Your properties". */
function fieldItems(query: string, fields: readonly QuickField[]): CompletionItem[] {
  let grouped = false;
  return fields.filter((f) => !query || [f.name, ...f.aliases].some((n) => n.toLowerCase().includes(query))).map((f) => {
    const group = f.property && !grouped ? 'Your properties' : undefined;
    if (group) grouped = true;
    return { kind: 'field', field: f.kind, id: `field:${f.key}`, label: f.name, insert: `/${f.name} `, ...(group ? { group } : {}) };
  });
}

/**
 * [CMD-43] The dates: Today, Tomorrow, the five days after tomorrow by weekday, Next week (the first
 * day of next week, ADR 072). Each inserts words quick entry reads as that date; narrowed by what's typed.
 */
function dateItems(query: string, today: string, weekStart: number): CompletionItem[] {
  const days: [string, string, string][] = [['Today', 'today', today], ['Tomorrow', 'tomorrow', addDays(today, 1)]];
  for (let n = 2; n <= 6; n++) {
    const d = addDays(today, n);
    days.push([shortWeekday(d), shortWeekday(d).toLowerCase(), d]);
  }
  days.push(['Next week', 'next week', startOfNextWeek(today, weekStart)]); // as the date pickers' Next week
  return days
    .filter(([label, words]) => !query || label.toLowerCase().includes(query) || words.includes(query))
    .map(([label, words, date]) => ({ kind: 'date', date, id: `date:${words}`, label, insert: `${words} ` }));
}

/** The values offered after `/field ` for a field that has a list: tags, a select's options, dates. */
function valueItems(word: string, before: string, fields: readonly QuickField[], ctx: CompletionContext): CompletionItem[] | null {
  const listed = (x: QuickField) => x.kind === 'tags' || x.kind === 'select' || x.kind === 'multi_select' || (x.kind === 'date' && ctx.dates !== undefined);
  const f = fields.find((x) => listed(x) && [x.name, ...x.aliases].some((n) => new RegExp(`(^|\\s)/${escape(n.toLowerCase())} $`).test(before)));
  if (!f) return null;
  const q = word.toLowerCase();
  if (f.kind === 'tags') return tagItems(word.replace(/^#/, ''), ctx.tags, '');
  if (f.kind === 'date' && ctx.dates) return dateItems(q, ctx.dates.today, ctx.dates.weekStart);
  return (f.property?.options ?? []).filter((o) => o.label.toLowerCase().includes(q)).map((o) => ({ kind: 'option', id: `option:${o.id}`, label: o.label, insert: `${o.label} ` }));
}

/**
 * [CMD-43] The completion list for the word the caret is at the end of: fields after `/`, tags after
 * `#`, and tags, a select's options or dates after `/field `. Null when there's nothing to complete.
 */
export function completionItems(text: string, caret: number, ctx: CompletionContext): Completion | null {
  if (/\S/.test(text[caret] ?? '')) return null; // only at the end of a word
  const start = text.slice(0, caret).search(/\S*$/);
  const word = text.slice(start, caret);
  const fields = quickFields(ctx.properties);
  const items = word.startsWith('#') ? tagItems(word.slice(1), ctx.tags, '#')
    : word.startsWith('/') ? fieldItems(word.slice(1).toLowerCase(), fields)
      : valueItems(word, text.slice(0, start).toLowerCase(), fields, ctx);
  return items?.length ? { start, end: caret, items } : null;
}
