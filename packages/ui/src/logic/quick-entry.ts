// [UI-68] [CMD-43] Quick entry in the entry row: the summary line and the completion lists.
import { quickFields, type PropertyDef, type QuickEntry, type QuickField } from '@cinnabar/core';
import { formatDayDate, propertyText } from './format';
import { tagPickerItems } from './tags';

/** One part of the summary line: "Do Thu 1 Oct", "#calls", "“May” kept as text". */
export interface SummaryPart {
  label?: string;
  value: string;
  kind: 'field' | 'tag' | 'kept';
}

/**
 * [UI-68] What Enter will create: null when nothing is recognised or kept as text; `title` ''
 * means "Needs a title". Order: dates, tags, Inbox and Someday, then properties in Settings order.
 */
export function quickSummary(
  q: QuickEntry, properties: readonly PropertyDef[], today: string, kept: readonly string[],
): { title: string; parts: SummaryPart[] } | null {
  if (!q.spans.some((s) => s.counts) && kept.length === 0) return null;
  const v = q.values;
  const parts: SummaryPart[] = [];
  const date = (label: string, d: string | undefined) => d && parts.push({ label, value: formatDayDate(d, today), kind: 'field' });
  date('Do', v.do_date);
  date('Due', v.due_date);
  date('Deadline', v.deadline);
  for (const t of v.tags) parts.push({ value: `#${t}`, kind: 'tag' });
  if (v.inbox) parts.push({ value: 'Inbox', kind: 'field' });
  if (v.someday) parts.push({ value: 'Someday', kind: 'field' });
  for (const f of quickFields(properties)) {
    if (!f.property || !(f.key in v.props)) continue;
    const value = v.props[f.key];
    const text = f.kind === 'boolean' ? (value ? 'yes' : 'no') : propertyText(f.property, value);
    if (text) parts.push({ label: f.name, value: text, kind: 'field' });
  }
  for (const k of kept) parts.push({ value: `“${k}” kept as text`, kind: 'kept' });
  return { title: q.title, parts };
}

/** An item of a completion list. `insert` replaces the word being completed. */
export interface CompletionItem {
  id: string;
  label: string;
  /** Shown on the right: the field's kind. */
  hint?: string;
  insert: string;
  /** Starts the "Your properties" group. */
  group?: string;
}

export interface Completion {
  /** The word being completed: [start, end) in the text. */
  start: number;
  end: number;
  items: CompletionItem[];
}

const KIND: Record<QuickField['kind'], string> = {
  date: 'date', tags: 'tags', yes: 'yes', boolean: 'yes/no', select: 'select', multi_select: 'multi-select',
  number: 'number', duration: 'duration', text: 'text', long_text: 'text', url: 'url',
};
const LIMIT = 12;

/**
 * [CMD-43] The completion list for the word the caret is at the end of: fields after `/`, tags after
 * `#`, and a select's options or tags after `/field `. Null when there's nothing to complete.
 */
export function completionAt(text: string, caret: number, properties: readonly PropertyDef[], tags: readonly string[]): Completion | null {
  if (/\S/.test(text[caret] ?? '')) return null; // only at the end of a word
  const start = text.slice(0, caret).search(/\S*$/);
  const word = text.slice(start, caret);
  const fields = quickFields(properties);
  const tagItems = (query: string, prefix: string): CompletionItem[] =>
    tagPickerItems(query, tags, new Set())
      .filter((i) => i.value.startsWith('tag:'))
      .map((i) => ({ id: i.value, label: i.label, insert: `${prefix}${i.value.slice(4)} ` }));
  let items: CompletionItem[] = [];
  if (word.startsWith('#')) items = tagItems(word.slice(1), '#');
  else if (word.startsWith('/')) {
    const q = word.slice(1).toLowerCase();
    let grouped = false;
    for (const f of fields) {
      if (q && ![f.name, ...f.aliases].some((n) => n.toLowerCase().includes(q))) continue;
      const group = f.property && !grouped ? 'Your properties' : undefined;
      if (group) grouped = true;
      items.push({ id: `field:${f.key}`, label: f.name, hint: KIND[f.kind], insert: `/${f.name} `, ...(group ? { group } : {}) });
    }
  } else {
    const before = text.slice(0, start).toLowerCase();
    const f = fields.find((x) => (x.kind === 'tags' || x.kind === 'select' || x.kind === 'multi_select') &&
      [x.name, ...x.aliases].some((n) => new RegExp(`(^|\\s)/${escape(n.toLowerCase())} $`).test(before)));
    if (!f) return null;
    if (f.kind === 'tags') items = tagItems(word.replace(/^#/, ''), '');
    else {
      const q = word.toLowerCase();
      items = (f.property?.options ?? []).filter((o) => o.label.toLowerCase().includes(q)).map((o) => ({ id: `option:${o.id}`, label: o.label, insert: `${o.label} ` }));
    }
  }
  if (items.length === 0) return null;
  return { start, end: caret, items: items.slice(0, LIMIT) };
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
