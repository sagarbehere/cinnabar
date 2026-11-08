// [CMD-36]–[CMD-40] Quick entry (ADR 039): tags, dates and properties typed or dictated with a new
// task's title. Pure: text in, title + fields + spans out. One parser for every device.
import { DATE_GROUPS, isDateField, findOption, isFlagField, normalizeTag, parseYesNo, QUICK_FIELDS, tagProblem, type QuickBuiltin } from '@cinnabar/filter';
import { TIME_FIELDS, type TimeField } from './date-group';
import { isWrittenTime, parseDatePhrase, parseDateTimePhrase, type TypedDate } from './dates';
import { compareOrder } from './ordering';
import type { PropertyDef } from './query';
import type { NewTask } from './tasks';
import { parseValue } from './values';

/** A field quick entry can set: the built-ins and every custom property ([CMD-37]). */
export interface QuickField {
  /** `do_date`, `due_date`, `deadline`, `tags`, `inbox`, `someday`, or a property's key. */
  key: string;
  name: string;
  /** Words that name it after `/` besides its name ("do", "tag", a property's key). */
  aliases: readonly string[];
  /** What it holds, as the `/` menu shows it ([CMD-43]). */
  kind: 'date' | 'tags' | 'yes' | PropertyDef['type'];
  property?: PropertyDef;
}

/** [CMD-43] What a built-in holds, as the `/` menu shows it: a yes/no is "yes". */
const quickKind = (type: QuickBuiltin['type']): QuickField['kind'] => (type === 'boolean' ? 'yes' : type);

/** The built-ins quick entry sets, with its own words for them ([CMD-37]); names, words and kinds from the catalogue (ADR 068, R-119). */
const BUILTINS: readonly QuickField[] = QUICK_FIELDS.map((f) => ({ key: f.name, name: f.label, aliases: f.quick.aliases, kind: quickKind(f.type) }));
const builtin = (key: string) => BUILTINS.find((f) => f.key === key) as QuickField;

/** [CMD-43] The fields in the `/` menu's order: built-ins, then properties in Settings order. */
export function quickFields(properties: readonly PropertyDef[]): QuickField[] {
  const own = [...properties].sort(compareOrder);
  return [...BUILTINS, ...own.map((p): QuickField => ({ key: p.key, name: p.name, aliases: [p.key], kind: p.type, property: p }))];
}

/** What the text sets; [DATA-45] each date's time of day (`HH:MM`) only with its date. */
export interface QuickValues extends Partial<Record<TimeField, string>> {
  do_date?: string;
  due_date?: string;
  deadline?: string;
  tags: string[];
  inbox?: boolean;
  someday?: boolean;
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

export interface QuickEntryContext {
  properties: readonly PropertyDef[];
  /** YYYY-MM-DD. */
  today: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday: where "next week" starts ([CMD-21]). */
  weekStart: number;
  /** [CMD-41] Parts kept as text: nothing overlapping them is recognised. */
  literal?: readonly { start: number; end: number }[];
}

interface Token {
  start: number;
  end: number;
  /** Lowercase, without a trailing full stop or comma ([CMD-38]); quotes kept. */
  word: string;
  /** Where the word ends (before the punctuation). */
  wordEnd: number;
}

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  const re = /"[^"]*"|\S+/g;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    const raw = m[0];
    // R-389: an "a.m." or "p.m." keeps its own dots (dictation writes them); any other word drops a trailing full stop or comma
    const trimmed = raw.startsWith('"') ? raw : /[ap]\.m\.,*$/i.test(raw) ? raw.replace(/,+$/, '') : raw.replace(/[.,]+$/, '');
    out.push({ start: m.index, end: m.index + raw.length, word: trimmed.toLowerCase(), wordEnd: m.index + (trimmed || raw).length });
  }
  return out;
}


const MAX_DATE_WORDS = 6;
/** The most words a duration takes (`1 hour 30 minutes`). */
const DURATION_WORDS = 4;

/** A value read from tokens [i, j): the value and where it ends. */
type Read = { value: unknown; next: number };

/** The text, read once: its tokens, the fields it can set, and the parts kept as text. Every stage reads it. */
export interface Scan {
  text: string;
  ctx: QuickEntryContext;
  fields: QuickField[];
  tokens: Token[];
}

/** A recognised piece: tokens [i, j), the field and value it sets; `counts` false for an unfinished `/field`. */
export type Piece = { i: number; j: number; field: string; value: unknown; counts: boolean };

const tokenAt = (s: Scan, i: number) => s.tokens[i] as Token;
const words = (s: Scan, i: number, j: number) => s.tokens.slice(i, j).map((t) => t.word).join(' ');
const unquote = (w: string) => (w.length >= 2 && w.startsWith('"') && w.endsWith('"') ? w.slice(1, -1) : undefined);

/** [CMD-41] Whether tokens [i, j) overlap a part kept as text. */
function isLiteral(s: Scan, i: number, j: number): boolean {
  const a = s.tokens[i]?.start ?? 0;
  const b = s.tokens[j - 1]?.wordEnd ?? 0;
  return (s.ctx.literal ?? []).some((l) => l.start < b && a < l.end);
}

/** The longest of `max` words or fewer from `at.i` (ending before `at.stop`, or exactly there when `exact`) that `read` takes. */
function tryLengths(at: { i: number; stop: number; exact: boolean }, max: number, read: (n: number) => unknown): Read | undefined {
  const { i, stop, exact } = at;
  for (let n = Math.min(max, stop - i); n >= 1; n--) {
    if (i + n > stop || (exact && i + n !== stop)) continue;
    const v = read(n);
    if (v !== undefined) return { value: v, next: i + n };
  }
  return undefined;
}

/** [CMD-39] A text field's value: one word, or a quoted phrase without its quotes. */
function textValue(s: Scan, i: number): string | undefined {
  const raw = s.text.slice(tokenAt(s, i).start, tokenAt(s, i).wordEnd);
  return unquote(raw) ?? (raw.startsWith('"') ? undefined : raw);
}

/**
 * [CMD-38] [CMD-39] A date field's value: a built-in date's, the date with a time written right after it (`fri 5pm`, ADR 200
 * decision 9) as a `TypedDate`; a date property's, the date alone (its time stays text until date properties have times).
 */
function readDateValue(s: Scan, key: string, phrase: string): TypedDate | string | undefined {
  return isDateField(key) ? parseDateTimePhrase(phrase, s.ctx.today, s.ctx.weekStart) : parseDatePhrase(phrase, s.ctx.today, s.ctx.weekStart);
}

/** [CMD-39] The value of a field in tokens from `at.i`, ending before `at.stop`; `at.exact`: must end there. */
function readValue(s: Scan, f: QuickField, at: { i: number; stop: number; exact: boolean }): Read | undefined {
  const { i } = at;
  switch (f.kind) {
    case 'date':
      return tryLengths(at, MAX_DATE_WORDS, (n) => {
        const phrase = words(s, i, i + n);
        // "due" as filler would read `due due fri`.
        return /^(due|deadline)\b/.test(phrase) ? undefined : readDateValue(s, f.key, phrase);
      });
    case 'tags':
      return tryLengths(at, 1, () => {
        const w = normalizeTag(tokenAt(s, i).word);
        return w && !tagProblem(w) ? w : undefined;
      });
    case 'boolean':
      return tryLengths(at, 1, () => parseYesNo(tokenAt(s, i).word));
    case 'select':
    case 'multi_select': {
      const options = f.property?.options ?? [];
      const longest = Math.max(0, ...options.map((o) => o.label.trim().split(/\s+/).length));
      return tryLengths(at, longest, (n) => findOption(options, words(s, i, i + n))?.id); // [PROP-20]
    }
    case 'number':
      return tryLengths(at, 1, () => parseValue({ type: 'number' }, tokenAt(s, i).word)); // [PROP-20] the one reader
    case 'duration':
      return tryLengths(at, DURATION_WORDS, (n) => parseValue({ type: 'duration' }, words(s, i, i + n)));
    case 'text':
    case 'long_text':
    case 'url':
      return tryLengths(at, 1, () => textValue(s, i));
    default:
      return undefined; // 'yes' (a built-in yes/no takes no value) and a type this version doesn't know
  }
}

/** The field a `/…` names at token i, and the token after its name (longest name first). */
function slashField(s: Scan, i: number): { f: QuickField; next: number } | undefined {
  const first = tokenAt(s, i);
  if (!first.word.startsWith('/') || first.word.length < 2) return undefined;
  let best: { f: QuickField; next: number } | undefined;
  for (const f of s.fields) {
    for (const name of [f.name, ...f.aliases]) {
      const parts = name.toLowerCase().trim().split(/\s+/);
      if (i + parts.length > s.tokens.length) continue;
      const said = [first.word.slice(1), ...s.tokens.slice(i + 1, i + parts.length).map((t) => t.word)];
      if (said.join(' ') === parts.join(' ') && (!best || i + parts.length > best.next)) best = { f, next: i + parts.length };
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
  let read = f.kind === 'yes' ? { value: true, next: named.next } : readValue(s, f, rest) ?? (f.kind === 'boolean' ? { value: true, next: named.next } : undefined);
  if (read && isLiteral(s, i, read.next)) read = undefined;
  return read ? { i, j: read.next, field: f.key, value: read.value, counts: true } : { i, j: named.next, field: f.key, value: undefined, counts: false };
}

/** [CMD-37] Stage one: the markers anywhere in the text, left to right. */
export function markers(s: Scan): Piece[] {
  const out: Piece[] = [];
  for (let i = 0; i < s.tokens.length; ) {
    const m = markerAt(s, i);
    if (m) out.push(m);
    i = m ? m.j : i + 1;
  }
  return out;
}

/** Tokens [i, j) hold no marker and no part kept as text. */
const plain = (s: Scan, marked: readonly Piece[], i: number, j: number) => {
  for (let k = i; k < j; k++) if (marked.some((m) => m.i <= k && k < m.j)) return false;
  return !isLiteral(s, i, j);
};

/** A piece from token i to `stop` that sets `field` to `value`. */
const pieceTo = (i: number, stop: number, field: string, value: unknown): Piece => ({ i, j: stop, field, value, counts: true });

/** [CMD-38] The built-ins' words at token i that end exactly at `stop`: `inbox`, `someday`, `tag x`, `due …`, `deadline …`. */
function wordPieces(s: Scan, i: number, at: { stop: number; datesOnly: boolean }): Piece[] {
  const { stop, datesOnly } = at;
  const w = tokenAt(s, i).word;
  const read = (field: string) => readValue(s, builtin(field), { i: i + 1, stop, exact: true });
  const out: Piece[] = [];
  if (!datesOnly && i === stop - 1 && isFlagField(w)) out.push(pieceTo(i, stop, w, true));
  const tag = !datesOnly && w === 'tag' && i === stop - 2 ? read('tags') : undefined;
  if (tag) out.push(pieceTo(i, stop, 'tags', tag.value));
  const field = w === 'due' ? 'due_date' : w === 'deadline' ? 'deadline' : undefined;
  const date = field && i + 1 < stop ? read(field) : undefined;
  if (field && date) out.push(pieceTo(i, stop, field, date.value));
  return out;
}

/** [CMD-38] A property named at token i with its value, and a date phrase (the do date), each ending exactly at `stop`. */
function propertyAndDatePieces(s: Scan, i: number, at: { stop: number; datesOnly: boolean }): Piece[] {
  const { stop, datesOnly } = at;
  const out: Piece[] = [];
  for (const f of s.fields) {
    if (!f.property || (datesOnly && f.kind !== 'date')) continue;
    const parts = f.name.toLowerCase().trim().split(/\s+/);
    if (i + parts.length >= stop || words(s, i, i + parts.length) !== parts.join(' ')) continue;
    const r = readValue(s, f, { i: i + parts.length, stop, exact: true });
    if (r) out.push(pieceTo(i, stop, f.key, r.value));
  }
  const w = tokenAt(s, i).word;
  const d = stop - i <= MAX_DATE_WORDS && w !== 'due' && w !== 'deadline' ? readDateValue(s, 'do_date', words(s, i, stop)) : undefined;
  if (d) out.push(pieceTo(i, stop, 'do_date', d));
  return out;
}

/** [CMD-38] The pieces a word at token i starts that end exactly at `stop`, in the order they are preferred. */
const piecesFrom = (s: Scan, i: number, at: { stop: number; datesOnly: boolean }): Piece[] => [...wordPieces(s, i, at), ...propertyAndDatePieces(s, i, at)];

/** [CMD-38] The longest piece ending exactly at `stop` that touches no marker; `datesOnly` after skipping a time. */
function pieceEndingAt(s: Scan, marked: readonly Piece[], at: { stop: number; datesOnly: boolean }): Piece | undefined {
  let best: Piece | undefined;
  for (let i = at.stop - 1; i >= 0 && at.stop - i <= MAX_DATE_WORDS + 4; i--) {
    for (const p of piecesFrom(s, i, at)) if (plain(s, marked, p.i, p.j) && (!best || p.i < best.i)) best = p;
  }
  return best;
}

/** [CMD-38] Tokens [i, stop) that are a written time ("5pm", "5 pm", "at 9:30"), as `dates.ts` reads one (R-389): i, or undefined. */
function timeBefore(s: Scan, marked: readonly Piece[], stop: number): number | undefined {
  const written = (i: number) => i >= 0 && isWrittenTime(words(s, i, stop), s.ctx.today, s.ctx.weekStart);
  let i = written(stop - 1) ? stop - 1 : written(stop - 2) ? stop - 2 : undefined; // "5pm"; "5 pm"
  if (i === undefined) return undefined;
  if (s.tokens[i - 1]?.word === 'at') i--;
  return plain(s, marked, i, stop) ? i : undefined;
}

/** [CMD-38] A date property's value ending where a time ending at `stop` starts: the time stays in the title (a built-in date takes it). */
function dateBeforeTime(s: Scan, marked: readonly Piece[], stop: number): Piece | undefined {
  const time = timeBefore(s, marked, stop);
  const p = time === undefined ? undefined : pieceEndingAt(s, marked, { stop: time, datesOnly: true });
  return p && !isDateField(p.field) ? p : undefined; // R-389: a built-in date followed by what it can't take stops the reading
}

/** [CMD-40] Whether a piece counts: a list field always; a single-valued one only the first time, from the right. */
function acceptor(s: Scan): (p: Piece) => boolean {
  const single = new Set<string>();
  const multi = (field: string) => field === 'tags' || s.fields.find((f) => f.key === field)?.kind === 'multi_select';
  return (p) => {
    if (!p.counts) return false;
    if (multi(p.field)) return true;
    if (single.has(p.field)) return false;
    single.add(p.field);
    return true;
  };
}

/**
 * [CMD-38] [CMD-40] Stage two: the words at the end, working back, through the markers there; then the markers
 * further left, right to left. The pieces found at the end, and every piece that counts.
 */
export function endPieces(s: Scan, marked: readonly Piece[]): { end: Piece[]; counted: Set<Piece> } {
  const accept = acceptor(s);
  const byLast = new Map(marked.map((m) => [m.j - 1, m]));
  const end: Piece[] = [];
  const counted = new Set<Piece>();
  let stop = s.tokens.length;
  while (stop > 0) {
    const m = byLast.get(stop - 1);
    if (m) {
      if (!accept(m)) break; // a superseded or unfinished marker is title text
      counted.add(m);
      stop = m.i;
      continue;
    }
    const p = pieceEndingAt(s, marked, { stop, datesOnly: false }) ?? dateBeforeTime(s, marked, stop);
    if (!p || !accept(p)) break;
    counted.add(p);
    end.push(p);
    stop = p.i;
  }
  for (const m of [...marked].reverse()) if (m.j <= stop && accept(m)) counted.add(m);
  return { end, counted };
}

/** A counted piece's value, laid into `values`: tags and multi-selects gather, the rest are set. */
function setValue(s: Scan, values: QuickValues, p: Piece): void {
  if (p.field === 'tags') {
    if (!values.tags.includes(p.value as string)) values.tags.push(p.value as string);
  } else if (isDateField(p.field)) {
    const { date, time } = p.value as TypedDate; // a built-in date's value ([CMD-38])
    values[p.field] = date;
    if (time !== null) values[DATE_GROUPS[p.field].time] = time;
  }
  else if (isFlagField(p.field)) values[p.field] = true;
  else if (s.fields.find((x) => x.key === p.field)?.kind === 'multi_select') {
    const had = (values.props[p.field] as string[] | undefined) ?? [];
    if (!had.includes(p.value as string)) values.props[p.field] = [...had, p.value as string];
  } else values.props[p.field] = p.value;
}

/** [CMD-36] [UI-68] Stage three: the values, the spans (tinted; an unfinished `/field` too) and the title left. */
export function assemble(s: Scan, pieces: { marked: readonly Piece[]; end: readonly Piece[]; counted: ReadonlySet<Piece> }): QuickEntry {
  const values: QuickValues = { tags: [], props: {} };
  const spans: QuickSpan[] = [];
  const used = new Set<number>();
  for (const p of [...pieces.marked, ...pieces.end].sort((a, b) => a.i - b.i)) {
    const isCounted = pieces.counted.has(p);
    if (!isCounted && p.counts) continue; // stays title text
    spans.push({ start: tokenAt(s, p.i).start, end: tokenAt(s, p.j - 1).wordEnd, field: p.field, counts: isCounted });
    if (!isCounted) continue;
    for (let k = p.i; k < p.j; k++) used.add(k);
    setValue(s, values, p);
  }
  let title = s.tokens.filter((_, k) => !used.has(k)).map((t) => s.text.slice(t.start, t.end)).join(' ');
  if (pieces.end.length > 0) title = title.replace(/,$/, '');
  return { title: title.trim(), values, spans };
}

/** The text read into tokens, with the fields it can set: what each stage takes. */
export const scan = (text: string, ctx: QuickEntryContext): Scan => ({ text, ctx, fields: quickFields(ctx.properties), tokens: tokenize(text) });

/** [CMD-36]–[CMD-40] Quick entry: the markers, the words at the end, then the result. */
export function parseQuickEntry(text: string, ctx: QuickEntryContext): QuickEntry {
  const s = scan(text, ctx);
  const marked = markers(s);
  const { end, counted } = endPieces(s, marked);
  return assemble(s, { marked, end, counted });
}

/** [CMD-36] What quick entry sets, as fields of a new task. */
export function quickTaskFields(v: QuickValues | undefined): Omit<NewTask, 'title'> {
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
  };
}
