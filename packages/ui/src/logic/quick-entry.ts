// [UI-68] [CMD-43] Quick entry in the entry row: the summary line and the completion lists.
import { parseDateInput, quickFields, type PropertyDef, type QuickEntry, type QuickField, type QuickValues } from '@cinnabar/core';
import { addDays } from '@cinnabar/filter';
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
  q: QuickEntry, properties: readonly PropertyDef[], today: string, kept: readonly string[], changed = false,
): { title: string; parts: SummaryPart[] } | null {
  if (!changed && !q.spans.some((s) => s.counts) && kept.length === 0) return null;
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
export function completionAt(text: string, caret: number, properties: readonly PropertyDef[], tags: readonly string[], today?: string): Completion | null {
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
    const f = fields.find((x) => (x.kind === 'tags' || x.kind === 'select' || x.kind === 'multi_select' || (x.kind === 'date' && today)) &&
      [x.name, ...x.aliases].some((n) => new RegExp(`(^|\\s)/${escape(n.toLowerCase())} $`).test(before)));
    if (!f) return null;
    if (f.kind === 'tags') items = tagItems(word.replace(/^#/, ''), '');
    else if (f.kind === 'date') items = dateItems(word.toLowerCase(), today as string);
    else {
      const q = word.toLowerCase();
      items = (f.property?.options ?? []).filter((o) => o.label.toLowerCase().includes(q)).map((o) => ({ id: `option:${o.id}`, label: o.label, insert: `${o.label} ` }));
    }
  }
  if (items.length === 0) return null;
  return { start, end: caret, items: items.slice(0, LIMIT) };
}

const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

/**
 * [CMD-43] The date list: Today, Tomorrow, the five days after tomorrow by weekday, Next week (next
 * Monday). Each inserts words quick entry reads as that date; narrowed by what's typed.
 */
function dateItems(query: string, today: string): CompletionItem[] {
  const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
  const days: [string, string, string][] = [['Today', 'today', today], ['Tomorrow', 'tomorrow', addDays(today, 1)]];
  for (let n = 2; n <= 6; n++) {
    const d = addDays(today, n);
    const name = WEEKDAYS[weekday(d)] as string;
    days.push([`${name[0]?.toUpperCase()}${name.slice(1)}`, name, d]);
  }
  days.push(['Next week', 'next monday', parseDateInput('next monday', today) as string]); // as the date pickers' Next week
  return days
    .filter(([label, words]) => !query || label.toLowerCase().includes(query) || words.includes(query))
    .map(([label, words, date]) => ({ id: `date:${words}`, label, hint: formatDayDate(date, today), insert: `${words} ` }));
}

/** [UI-70] One of the task's own fields, shown as a tint in the row editor. */
export interface OwnTint {
  /** Unique in the row: `tag:<tag>` or the field's key. */
  id: string;
  /** `tags`, `do_date`, `due_date`, `deadline`, `someday`, or a property's key. */
  field: string;
  /** As quick entry would write it: `#calls`, `Fri 2 Oct`, `due Mon 5 Oct`, `priority P1`. */
  label: string;
  /** The field's name, for `/<name> ` when the tint is clicked. */
  name: string;
  /** The stored value (a tag, a date, an option id, …). */
  value: unknown;
}

/**
 * [UI-70] The task's own fields (not inherited, not Inbox), in order: tags, do date, due date,
 * deadline, Someday, then properties in Settings order. `task` is a tasks_v row, with `__own` columns.
 */
export function ownTints(task: Record<string, unknown>, properties: readonly PropertyDef[], today: string): OwnTint[] {
  const out: OwnTint[] = [];
  for (const tag of (task.tags as string[] | undefined) ?? []) out.push({ id: `tag:${tag}`, field: 'tags', label: `#${tag}`, name: 'Tags', value: tag });
  const dates = [['do_date', 'Do date', ''], ['due_date', 'Due date', 'due '], ['deadline', 'Deadline', 'deadline ']] as const;
  for (const [key, name, word] of dates) {
    const d = task[`${key}__own`];
    if (typeof d === 'string' && d) out.push({ id: key, field: key, label: `${word}${formatDayDate(d, today)}`, name, value: d });
  }
  if (task.someday__own === 1) out.push({ id: 'someday', field: 'someday', label: 'someday', name: 'Someday', value: true });
  for (const f of quickFields(properties)) {
    const p = f.property;
    if (!p) continue;
    let value = task[`${p.key}__own`];
    if (value === null || value === undefined || value === '') continue;
    if (p.type === 'multi_select' && typeof value === 'string') value = JSON.parse(value) as unknown;
    if (p.type === 'boolean') value = value === 1 || value === true;
    const text = p.type === 'boolean' ? (value ? 'yes' : 'no') : propertyText(p, value);
    if (text) out.push({ id: p.key, field: p.key, label: `${p.name.toLowerCase()} ${text}`, name: p.name, value });
  }
  return out;
}

/** [CMD-44] Whether a typed value replaces this tint's field (tags and multi-select options add up instead). */
export function supersedes(v: QuickValues, t: OwnTint): boolean {
  if (t.field === 'tags') return false;
  if (t.field in v) return v[t.field as keyof QuickValues] !== undefined;
  return t.field in v.props && !Array.isArray(v.props[t.field]);
}

/**
 * [UI-70] The fields the task will have after Enter: its remaining own fields, with typed values
 * replacing them (tags and multi-select options added).
 */
export function mergedValues(own: readonly OwnTint[], typed: QuickValues): QuickValues {
  const v: QuickValues = { tags: [], props: {} };
  for (const t of own) {
    if (t.field === 'tags') v.tags.push(t.value as string);
    else if (t.field === 'do_date' || t.field === 'due_date' || t.field === 'deadline') v[t.field] = t.value as string;
    else if (t.field === 'someday') v.someday = true;
    else v.props[t.field] = t.value;
  }
  for (const tag of typed.tags) if (!v.tags.includes(tag)) v.tags.push(tag);
  for (const f of ['do_date', 'due_date', 'deadline'] as const) if (typed[f]) v[f] = typed[f];
  if (typed.inbox) v.inbox = true;
  if (typed.someday) v.someday = true;
  for (const [key, value] of Object.entries(typed.props)) {
    const had = v.props[key];
    v.props[key] = Array.isArray(had) && Array.isArray(value) ? [...new Set([...had, ...value])] : value;
  }
  return v;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
