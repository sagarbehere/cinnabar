// [CMD-36]–[CMD-40] [CMD-60] Quick entry (ADR 039): tags, dates, properties and a repeat typed or dictated with a new
// task's title. Pure: text in, title + fields + spans out. One parser for every device. Stage one, the markers, and stage
// three, the result, are here; the text's reading is `quick-scan.ts`'s, stage two `quick-end-pieces.ts`'s, a repeat `quick-repeat.ts`'s.
import { DATE_GROUPS, isDateField, isFlagField, normalizeTag, tagProblem, foldCase } from '@cinnabar/filter';
import { dateEditValue, TIME_FIELDS, type TimeField } from './date-group';
import type { TypedDate } from './dates';
import { endPieces } from './quick-end-pieces';
import { readRepeatValue } from './quick-repeat';
import { isLiteral, readValue, scan, tokenAt, type Piece, type QuickEntryContext, type Scan } from './quick-scan';
import type { NewRepeat } from './repeat-plan';
import type { NewTaskInput } from './typed-repeat';

export { quickFields, quickMarker, REPEAT_FIELD, type QuickEntryContext, type QuickField } from './quick-scan';

/** What the text sets; [DATA-45] each date's time of day (`HH:MM`) only with its date. */
export interface QuickValues extends Partial<Record<TimeField, string>> {
  do_date?: string;
  due_date?: string;
  deadline?: string;
  tags: string[];
  inbox?: boolean;
  someday?: boolean;
  /** [CMD-60] The repeat typed, as typed, with the time at its end: its rule is worked out when the task is made. */
  repeat?: NewRepeat;
  /** Custom property values by key, as stored (option ids for selects). */
  props: Record<string, unknown>;
}

/** A recognised part of the text, [start, end) in characters. */
export interface QuickSpan {
  start: number;
  end: number;
  /** The field it sets (see `QuickField.key`). */
  field: string;
  /** false: a `/field` whose name matches but whose value isn't there yet (tinted, sets nothing, [UI-68]). */
  counts: boolean;
}

/** [CMD-36] [UI-68] What the summary line says when no title is left: Enter creates nothing. */
export const NO_TITLE_TEXT = 'Needs a title';

export interface QuickEntry {
  /** The text without the recognised parts; '' means `NO_TITLE_TEXT` ([CMD-36]). */
  title: string;
  values: QuickValues;
  /** Left to right. */
  spans: QuickSpan[];
}

/** The field a `/…` names at token i, and the token after its name (longest name first). */
function slashField(s: Scan, i: number): { f: Scan['fields'][number]; next: number } | undefined {
  const first = tokenAt(s, i);
  if (!first.word.startsWith('/') || first.word.length < 2) return undefined;
  let best: { f: Scan['fields'][number]; next: number } | undefined;
  for (const f of s.fields) {
    for (const name of [f.name, ...f.aliases]) {
      const parts = foldCase(name).trim().split(/\s+/);
      if (i + parts.length > s.tokens.length) continue;
      const said = [first.word.slice(1), ...s.tokens.slice(i + 1, i + parts.length).map((t) => t.word)];
      if (said.join(' ') === parts.join(' ') && (!best || i + parts.length > best.next))
        best = { f, next: i + parts.length };
    }
  }
  return best;
}

/** [CMD-37] A `#tag` at token i, or a `/field` and its value (a yes/no with none is yes); an unfinished `/field` doesn't count. */
function markerAt(s: Scan, i: number): Piece | undefined {
  const t = tokenAt(s, i);
  if (t.word.startsWith('#') && !isLiteral(s, i, i + 1)) {
    const tag = normalizeTag(t.word);
    if (tag && !tagProblem(tag)) return { i, j: i + 1, field: 'tags', value: tag, counts: true };
  }
  const named = t.word.startsWith('/') ? slashField(s, i) : undefined;
  if (!named || isLiteral(s, i, named.next)) return undefined;
  const { f } = named;
  const rest = { i: named.next, stop: s.tokens.length, exact: false };
  const value = f.kind === 'repeat' ? readRepeatValue(s, rest) : readValue(s, f, rest); // [CMD-60]
  let read =
    f.kind === 'yes'
      ? { value: true, next: named.next }
      : (value ?? (f.kind === 'boolean' ? { value: true, next: named.next } : undefined));
  if (read && isLiteral(s, i, read.next)) read = undefined;
  return read
    ? { i, j: read.next, field: f.key, value: read.value, counts: true }
    : { i, j: named.next, field: f.key, value: undefined, counts: false };
}

/** [CMD-37] Stage one: the markers anywhere in the text, left to right. */
export function markers(s: Scan): Piece[] {
  const out: Piece[] = [];
  for (let i = 0; i < s.tokens.length;) {
    const m = markerAt(s, i);
    if (m) out.push(m);
    i = m ? m.j : i + 1;
  }
  return out;
}

/** A counted piece's value, laid into `values`: tags and multi-selects gather, the rest are set. */
function setValue(s: Scan, values: QuickValues, p: Piece): void {
  const kind = s.fields.find((x) => x.key === p.field)?.kind;
  if (p.field === 'tags') {
    if (!values.tags.includes(p.value as string)) values.tags.push(p.value as string);
  } else if (isDateField(p.field)) {
    const { date, time } = p.value as TypedDate; // a built-in date's value ([CMD-38])
    values[p.field] = date;
    if (time !== null) values[DATE_GROUPS[p.field].time] = time;
  } else if (kind === 'date') {
    const { date, time } = p.value as TypedDate; // [PROP-27] a date property's: a time typed is set in the clock's zone when written
    values.props[p.field] = time === null ? date : dateEditValue({ date, time });
  } else if (kind === 'repeat')
    values.repeat = p.value as NewRepeat; // [CMD-60]
  else if (isFlagField(p.field)) values[p.field] = true;
  else if (kind === 'multi_select') {
    const had = (values.props[p.field] as string[] | undefined) ?? [];
    if (!had.includes(p.value as string)) values.props[p.field] = [...had, p.value as string];
  } else values.props[p.field] = p.value;
}

/** [CMD-36] [UI-68] Stage three: the values, the spans (tinted; an unfinished `/field` too) and the title left. */
export function assemble(
  s: Scan,
  pieces: { marked: readonly Piece[]; start: readonly Piece[]; end: readonly Piece[]; counted: ReadonlySet<Piece> },
): QuickEntry {
  const values: QuickValues = { tags: [], props: {} };
  const spans: QuickSpan[] = [];
  const used = new Set<number>();
  for (const p of [...pieces.marked, ...pieces.start, ...pieces.end].sort((a, b) => a.i - b.i)) {
    const isCounted = pieces.counted.has(p);
    if (!isCounted && p.counts) continue; // stays title text
    spans.push({
      start: tokenAt(s, p.i).start,
      end: p.tintEnd ?? tokenAt(s, p.j - 1).wordEnd,
      field: p.field,
      counts: isCounted,
    });
    if (!isCounted) continue;
    for (let k = p.i; k < p.j; k++) used.add(k);
    setValue(s, values, p);
  }
  let title = s.tokens
    .filter((_, k) => !used.has(k))
    .map((t) => s.text.slice(t.start, t.end))
    .join(' ');
  if (pieces.end.length > 0) title = title.replace(/,$/, '');
  return { title: title.trim(), values, spans };
}

/** [CMD-36]–[CMD-40] [CMD-60] Quick entry: the markers, the plain words at either end, then the result. */
export function parseQuickEntry(text: string, ctx: QuickEntryContext): QuickEntry {
  const s = scan(text, ctx);
  const marked = markers(s);
  const plain = endPieces(s, marked);
  return assemble(s, { marked, ...plain });
}

/** [CMD-36] [CMD-60] What quick entry sets, as fields of a new task: its repeat too. */
export function quickTaskFields(v: QuickValues | undefined): Omit<NewTaskInput, 'title'> {
  if (!v) return {};
  return {
    ...(v.do_date ? { do_date: v.do_date } : {}),
    ...(v.due_date ? { due_date: v.due_date } : {}),
    ...(v.deadline ? { deadline: v.deadline } : {}),
    ...Object.fromEntries(TIME_FIELDS.flatMap((f) => (v[f] ? [[f, v[f]]] : []))), // [DATA-45] each with its date, above
    ...(v.inbox ? { inbox: true } : {}),
    ...(v.someday ? { someday: true } : {}),
    ...(v.tags.length ? { tags: v.tags } : {}),
    ...(Object.keys(v.props).length ? { props: v.props } : {}),
    ...(v.repeat ? { repeat: v.repeat } : {}),
  };
}
