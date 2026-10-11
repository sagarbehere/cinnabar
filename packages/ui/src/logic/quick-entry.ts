// [UI-68] [CMD-43] Quick entry in the entry row: the summary line and the completion lists.
import { formatValue, quickFields, type PropertyDef, type QuickEntry, type QuickField, type QuickValues } from '@cinnabar/core';
import { addDays, builtinName, startOfNextWeek, DATE_FIELDS, FLAG_FIELDS, isDateField, isFlagField } from '@cinnabar/filter';
import { formatDayDate } from './format';
import { tagPickerItems } from './tags';

const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** One part of the summary line: "Do Thu 1 Oct", "#calls", "“May” kept as text". */
export interface SummaryPart {
  label?: string;
  value: string;
  kind: 'field' | 'tag' | 'kept';
}

/** [UI-68] The built-ins' parts: "Do Mon 28 Sep · Due Fri 2 Oct" (each date by its word, ADR 068), tags, Inbox, Someday. */
function builtinParts(v: QuickValues, today: string): SummaryPart[] {
  const dates = DATE_FIELDS.flatMap((f): SummaryPart[] => {
    const d = v[f];
    return d ? [{ label: capitalised(builtinName(f, 'word')), value: formatDayDate(d, today), kind: 'field' }] : [];
  });
  const flags = FLAG_FIELDS.filter((f) => v[f]).map((f): SummaryPart => ({ value: builtinName(f), kind: 'field' }));
  return [...dates, ...v.tags.map((t): SummaryPart => ({ value: `#${t}`, kind: 'tag' })), ...flags];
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
  parts.push(...builtinParts(v, today));
  for (const f of quickFields(properties)) {
    if (!f.property || !(f.key in v.props)) continue;
    const value = v.props[f.key];
    const text = formatValue(f.property, value); // [PROP-21] yes/no as yes/no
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

/** [CMD-36] What quick entry needs from the app: the properties, existing tags, today and the week start. */
export interface QuickContext {
  properties: readonly PropertyDef[];
  tags: readonly string[];
  /** YYYY-MM-DD. */
  today: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday. */
  weekStart: number;
}
type Dates = Pick<QuickContext, 'today' | 'weekStart'>;

/**
 * [CMD-43] The completion list for the word the caret is at the end of: fields after `/`, tags after
 * `#`, and a select's options or tags after `/field `; dates after a date field when `dates` is
 * given. Null when there's nothing to complete.
 */
export function completionAt(
  text: string, caret: number, properties: readonly PropertyDef[], tags: readonly string[], dates?: Dates,
): Completion | null {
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
    const f = fields.find((x) => (x.kind === 'tags' || x.kind === 'select' || x.kind === 'multi_select' || (x.kind === 'date' && dates)) &&
      [x.name, ...x.aliases].some((n) => new RegExp(`(^|\\s)/${escape(n.toLowerCase())} $`).test(before)));
    if (!f) return null;
    if (f.kind === 'tags') items = tagItems(word.replace(/^#/, ''), '');
    else if (f.kind === 'date') items = dateItems(word.toLowerCase(), dates as Dates);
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
 * [CMD-43] The date list: Today, Tomorrow, the five days after tomorrow by weekday, Next week (the
 * first day of next week, ADR 072). Each inserts words quick entry reads as that date; narrowed by what's typed.
 */
function dateItems(query: string, { today, weekStart }: Dates): CompletionItem[] {
  const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
  const days: [string, string, string][] = [['Today', 'today', today], ['Tomorrow', 'tomorrow', addDays(today, 1)]];
  for (let n = 2; n <= 6; n++) {
    const d = addDays(today, n);
    const name = WEEKDAYS[weekday(d)] as string;
    days.push([`${name[0]?.toUpperCase()}${name.slice(1)}`, name, d]);
  }
  days.push(['Next week', 'next week', startOfNextWeek(today, weekStart)]); // as the date pickers' Next week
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

/** [UI-70] The own dates, written as quick entry reads them: a do date alone, the others after their word ("due Mon 5 Oct"). */
function ownDateTints(task: Record<string, unknown>, today: string): OwnTint[] {
  return DATE_FIELDS.flatMap((key): OwnTint[] => {
    const d = task[`${key}__own`];
    const word = key === 'do_date' ? '' : `${builtinName(key, 'word')} `;
    return typeof d === 'string' && d ? [{ id: key, field: key, label: `${word}${formatDayDate(d, today)}`, name: builtinName(key), value: d }] : [];
  });
}

/**
 * [UI-70] The task's own fields (not inherited, not Inbox), in order: tags, do date, due date,
 * deadline, Someday, then properties in Settings order. `task` is a tasks_v row, with `__own` columns.
 */
export function ownTints(task: Record<string, unknown>, properties: readonly PropertyDef[], today: string): OwnTint[] {
  const out: OwnTint[] = [];
  for (const tag of (task.tags as string[] | undefined) ?? []) out.push({ id: `tag:${tag}`, field: 'tags', label: `#${tag}`, name: 'Tags', value: tag });
  out.push(...ownDateTints(task, today));
  if (task.someday__own === true) out.push({ id: 'someday', field: 'someday', label: 'someday', name: builtinName('someday'), value: true });
  for (const f of quickFields(properties)) {
    const p = f.property;
    if (!p) continue;
    const value = task[`${p.key}__own`];
    if (value === null || value === undefined || value === '') continue;
    const text = formatValue(p, value); // [PROP-21]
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
    else if (isDateField(t.field)) v[t.field] = t.value as string;
    else if (isFlagField(t.field)) v[t.field] = true;
    else v.props[t.field] = t.value;
  }
  for (const tag of typed.tags) if (!v.tags.includes(tag)) v.tags.push(tag);
  for (const f of DATE_FIELDS) if (typed[f]) v[f] = typed[f];
  for (const f of FLAG_FIELDS) if (typed[f]) v[f] = true;
  for (const [key, value] of Object.entries(typed.props)) {
    const had = v.props[key];
    v.props[key] = Array.isArray(had) && Array.isArray(value) ? [...new Set([...had, ...value])] : value;
  }
  return v;
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
