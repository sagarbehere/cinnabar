// [CMD-36]–[CMD-40] Quick entry (ADR 039): tags, dates and properties typed or dictated with a new
// task's title. Pure: text in, title + fields + spans out. One parser for every device.
import type { CoreContext } from './context';
import { parseDatePhrase } from './dates';
import { getTask, type PropertyDef, type Schema } from './query';
import { setFlagTx, setPropertyTx, setTagsTx, tagProblem, tagsOf, updateTaskTx, type NewTask, type TaskPatch } from './tasks';
import type { Tx } from './tx';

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

const BUILTINS: readonly QuickField[] = [
  { key: 'do_date', name: 'Do date', aliases: ['do'], kind: 'date' },
  { key: 'due_date', name: 'Due date', aliases: ['due'], kind: 'date' },
  { key: 'deadline', name: 'Deadline', aliases: [], kind: 'date' },
  { key: 'tags', name: 'Tags', aliases: ['tag'], kind: 'tags' },
  { key: 'inbox', name: 'Inbox', aliases: [], kind: 'yes' },
  { key: 'someday', name: 'Someday', aliases: [], kind: 'yes' },
];

/** [CMD-43] The fields in the `/` menu's order: built-ins, then properties in Settings order. */
export function quickFields(properties: readonly PropertyDef[]): QuickField[] {
  const own = [...properties].sort((a, b) => (a.order_key < b.order_key ? -1 : a.order_key > b.order_key ? 1 : 0));
  return [...BUILTINS, ...own.map((p): QuickField => ({ key: p.key, name: p.name, aliases: [p.key], kind: p.type, property: p }))];
}

/** What the text sets. */
export interface QuickValues {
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

export interface QuickEntry {
  /** The text without the recognised parts; '' means "Needs a title" ([CMD-36]). */
  title: string;
  values: QuickValues;
  /** Left to right. */
  spans: QuickSpan[];
}

export interface QuickEntryContext {
  properties: readonly PropertyDef[];
  /** YYYY-MM-DD. */
  today: string;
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
    const trimmed = raw.startsWith('"') ? raw : raw.replace(/[.,]+$/, '');
    out.push({ start: m.index, end: m.index + raw.length, word: trimmed.toLowerCase(), wordEnd: m.index + (trimmed || raw).length });
  }
  return out;
}

/** [CMD-39] Minutes: `15m`, `1h30m`, `90`, "1 hour", "30 minutes", "1 hour 30 minutes". */
export function parseDuration(text: string): number | undefined {
  const m = /^(?:(\d+)\s*(?:h|hr|hrs|hour|hours))?\s*(?:(\d+)\s*(?:m|min|mins|minute|minutes)?)?$/.exec(text.trim().toLowerCase());
  return m && (m[1] || m[2]) ? Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0) : undefined;
}

const TIME = /^(\d{1,2}(:\d{2})?(am|pm|a\.m\.|p\.m\.)|\d{1,2}:\d{2}|noon|midnight)$/;
const MERIDIEM = /^(am|pm|a\.m\.|p\.m\.)$/;
const YES: Record<string, boolean> = { yes: true, true: true, no: false, false: false };
const MAX_DATE_WORDS = 6;

/** A value read from tokens [i, j): the value and where it ends. */
type Read = { value: unknown; next: number };

export function parseQuickEntry(text: string, ctx: QuickEntryContext): QuickEntry {
  const fields = quickFields(ctx.properties);
  const tokens = tokenize(text);
  const literal = ctx.literal ?? [];
  const isLiteral = (i: number, j: number) => {
    const a = tokens[i]?.start ?? 0;
    const b = tokens[j - 1]?.wordEnd ?? 0;
    return literal.some((l) => l.start < b && a < l.end);
  };
  const words = (i: number, j: number) => tokens.slice(i, j).map((t) => t.word).join(' ');
  const unquote = (w: string) => (w.length >= 2 && w.startsWith('"') && w.endsWith('"') ? w.slice(1, -1) : undefined);

  /** [CMD-39] The value of a field in tokens from `i`, ending at `stop` (exclusive); `exact`: must end there. */
  function readValue(f: QuickField, i: number, stop: number, exact: boolean): Read | undefined {
    const ends = (n: number) => i + n <= stop && (!exact || i + n === stop);
    const tryLengths = (max: number, read: (n: number) => unknown): Read | undefined => {
      for (let n = Math.min(max, stop - i); n >= 1; n--) {
        if (!ends(n)) continue;
        const v = read(n);
        if (v !== undefined) return { value: v, next: i + n };
      }
      return undefined;
    };
    switch (f.kind) {
      case 'date':
        return tryLengths(MAX_DATE_WORDS, (n) => {
          const phrase = words(i, i + n);
          // A time right after the date stays text ([CMD-38]); "due" as filler would read `due due fri`.
          return /^(due|deadline)\b/.test(phrase) ? undefined : parseDatePhrase(phrase, ctx.today);
        });
      case 'tags':
        return tryLengths(1, () => {
          const w = (tokens[i] as Token).word.replace(/^#/, '');
          return w && !tagProblem(w) ? w : undefined;
        });
      case 'yes':
        return undefined;
      case 'boolean':
        return tryLengths(1, () => YES[(tokens[i] as Token).word]);
      case 'select':
      case 'multi_select': {
        const options = f.property?.options ?? [];
        const longest = Math.max(0, ...options.map((o) => o.label.trim().split(/\s+/).length));
        return tryLengths(longest, (n) => {
          const said = words(i, i + n);
          return options.find((o) => o.label.trim().toLowerCase().split(/\s+/).join(' ') === said)?.id;
        });
      }
      case 'number':
        return tryLengths(1, () => {
          const n = Number((tokens[i] as Token).word);
          return (tokens[i] as Token).word !== '' && Number.isFinite(n) ? n : undefined;
        });
      case 'duration':
        return tryLengths(4, (n) => parseDuration(words(i, i + n)));
      case 'text':
      case 'long_text':
      case 'url':
        return tryLengths(1, () => {
          const raw = text.slice((tokens[i] as Token).start, (tokens[i] as Token).wordEnd);
          return unquote(raw) ?? (raw.startsWith('"') ? undefined : raw);
        });
      default:
        return undefined;
    }
  }

  /** The field a `/…` names at token i, and the token after its name (longest name first). */
  function slashField(i: number): { f: QuickField; next: number } | undefined {
    const first = tokens[i] as Token;
    if (!first.word.startsWith('/') || first.word.length < 2) return undefined;
    let best: { f: QuickField; next: number } | undefined;
    for (const f of fields) {
      for (const name of [f.name, ...f.aliases]) {
        const parts = name.toLowerCase().trim().split(/\s+/);
        if (i + parts.length > tokens.length) continue;
        const said = [first.word.slice(1), ...tokens.slice(i + 1, i + parts.length).map((t) => t.word)];
        if (said.join(' ') === parts.join(' ') && (!best || i + parts.length > best.next)) best = { f, next: i + parts.length };
      }
    }
    return best;
  }

  // ---- Markers anywhere ([CMD-37])
  type Piece = { i: number; j: number; field: string; value: unknown; counts: boolean };
  const markers: Piece[] = [];
  for (let i = 0; i < tokens.length; ) {
    const t = tokens[i] as Token;
    if (t.word.startsWith('#') && !isLiteral(i, i + 1)) {
      const tag = t.word.slice(1);
      if (tag && !tagProblem(tag)) {
        markers.push({ i, j: i + 1, field: 'tags', value: tag, counts: true });
        i++;
        continue;
      }
    }
    const named = t.word.startsWith('/') ? slashField(i) : undefined;
    if (named && !isLiteral(i, named.next)) {
      const { f } = named;
      let read: Read | undefined;
      if (f.kind === 'yes') read = { value: true, next: named.next };
      else if (f.kind === 'boolean') read = readValue(f, named.next, tokens.length, false) ?? { value: true, next: named.next };
      else read = readValue(f, named.next, tokens.length, false);
      if (read && isLiteral(i, read.next)) read = undefined;
      markers.push(read ? { i, j: read.next, field: f.key, value: read.value, counts: true } : { i, j: named.next, field: f.key, value: undefined, counts: false });
      i = read ? read.next : named.next;
      continue;
    }
    i++;
  }
  const markerAt = new Map<number, Piece>(); // by last token
  for (const m of markers) markerAt.set(m.j - 1, m);

  // ---- Words at the end, working back ([CMD-38])
  const endPieces: Piece[] = [];
  const plain = (i: number, j: number) => {
    for (let k = i; k < j; k++) if (markers.some((m) => m.i <= k && k < m.j)) return false;
    return !isLiteral(i, j);
  };
  const props = fields.filter((f) => f.property);
  /** The longest piece ending exactly at `stop`; `datesOnly` after skipping a time. */
  function pieceEndingAt(stop: number, datesOnly: boolean): Piece | undefined {
    let best: Piece | undefined;
    const offer = (p: Piece) => {
      if (plain(p.i, p.j) && (!best || p.i < best.i)) best = p;
    };
    for (let i = stop - 1; i >= 0 && stop - i <= MAX_DATE_WORDS + 4; i--) {
      const w = (tokens[i] as Token).word;
      if (!datesOnly) {
        if (i === stop - 1 && (w === 'inbox' || w === 'someday')) offer({ i, j: stop, field: w, value: true, counts: true });
        if (w === 'tag' && i === stop - 2) {
          const r = readValue(BUILTINS[3] as QuickField, i + 1, stop, true);
          if (r) offer({ i, j: stop, field: 'tags', value: r.value, counts: true });
        }
      }
      if ((w === 'due' || w === 'deadline') && i + 1 < stop) {
        const r = readValue(BUILTINS[w === 'due' ? 1 : 2] as QuickField, i + 1, stop, true);
        if (r) offer({ i, j: stop, field: w === 'due' ? 'due_date' : 'deadline', value: r.value, counts: true });
      }
      for (const f of props) {
        if (datesOnly && f.kind !== 'date') continue;
        const parts = f.name.toLowerCase().trim().split(/\s+/);
        if (i + parts.length >= stop || words(i, i + parts.length) !== parts.join(' ')) continue;
        const r = readValue(f, i + parts.length, stop, true);
        if (r) offer({ i, j: stop, field: f.key, value: r.value, counts: true });
      }
      if (stop - i <= MAX_DATE_WORDS && !['due', 'deadline'].includes(w)) {
        const d = parseDatePhrase(words(i, stop), ctx.today);
        if (d) offer({ i, j: stop, field: 'do_date', value: d, counts: true });
      }
    }
    return best;
  }
  /** Tokens [i, stop) that are a time ("5pm", "5 pm", "at 9:30"), or undefined. */
  function timeBefore(stop: number): number | undefined {
    let i = stop - 1;
    const last = tokens[i]?.word;
    if (last === undefined) return undefined;
    if (MERIDIEM.test(last) && /^\d{1,2}(:\d{2})?$/.test(tokens[i - 1]?.word ?? '')) i--;
    else if (!TIME.test(last)) return undefined;
    if (tokens[i - 1]?.word === 'at') i--;
    return plain(i, stop) ? i : undefined;
  }

  const single = new Set<string>(); // [CMD-40] single-valued fields already set, from the right
  const multi = (field: string) => field === 'tags' || fields.find((f) => f.key === field)?.kind === 'multi_select';
  const accept = (p: Piece) => {
    if (!p.counts) return false;
    if (multi(p.field)) return true;
    if (single.has(p.field)) return false;
    single.add(p.field);
    return true;
  };
  const counted = new Set<Piece>();
  let stop = tokens.length;
  while (stop > 0) {
    const m = markerAt.get(stop - 1);
    if (m) {
      if (accept(m)) counted.add(m);
      else break; // a superseded or unfinished marker is title text
      stop = m.i;
      continue;
    }
    let p = pieceEndingAt(stop, false);
    if (!p) {
      const t = timeBefore(stop);
      if (t !== undefined) p = pieceEndingAt(t, true); // the time stays in the title
    }
    if (!p || !accept(p)) break;
    counted.add(p);
    endPieces.push(p);
    stop = p.i;
  }
  // Markers further left, right to left.
  for (const m of [...markers].reverse()) {
    if (m.j <= stop && accept(m)) counted.add(m);
  }

  // ---- The result
  const values: QuickValues = { tags: [], props: {} };
  const spans: QuickSpan[] = [];
  const used = new Set<number>();
  for (const p of [...markers, ...endPieces].sort((a, b) => a.i - b.i)) {
    const isCounted = counted.has(p);
    if (!isCounted && p.counts) continue; // stays title text
    const last = tokens[p.j - 1] as Token;
    spans.push({ start: (tokens[p.i] as Token).start, end: last.wordEnd, field: p.field, counts: isCounted });
    if (!isCounted) continue;
    for (let k = p.i; k < p.j; k++) used.add(k);
    const f = fields.find((x) => x.key === p.field);
    if (p.field === 'tags') {
      if (!values.tags.includes(p.value as string)) values.tags.push(p.value as string);
    } else if (p.field === 'do_date' || p.field === 'due_date' || p.field === 'deadline') values[p.field] = p.value as string;
    else if (p.field === 'inbox' || p.field === 'someday') values[p.field] = true;
    else if (f?.kind === 'multi_select') {
      const had = (values.props[p.field] as string[] | undefined) ?? [];
      if (!had.includes(p.value as string)) values.props[p.field] = [...had, p.value as string];
    } else values.props[p.field] = p.value;
  }
  let title = tokens.filter((_, k) => !used.has(k)).map((t) => text.slice(t.start, t.end)).join(' ');
  if (endPieces.length > 0) title = title.replace(/,$/, '');
  return { title: title.trim(), values, spans };
}

/** [CMD-36] What quick entry sets, as fields of a new task. */
export function quickTaskFields(v: QuickValues | undefined): Omit<NewTask, 'title'> {
  if (!v) return {};
  return {
    ...(v.do_date ? { do_date: v.do_date } : {}),
    ...(v.due_date ? { due_date: v.due_date } : {}),
    ...(v.deadline ? { deadline: v.deadline } : {}),
    ...(v.inbox ? { inbox: true } : {}),
    ...(v.someday ? { someday: true } : {}),
    ...(v.tags.length ? { tags: v.tags } : {}),
    ...(Object.keys(v.props).length ? { props: v.props } : {}),
  };
}

/** [CMD-44] What the row editor saves: the title, the typed fields, and the fields whose tints were removed. */
export interface RowEdit {
  title: string;
  values?: QuickValues | undefined;
  clear?: {
    /** Tags removed. */
    tags?: readonly string[] | undefined;
    /** `do_date`, `due_date`, `deadline`, `inbox`, `someday`, or a property's key. */
    fields?: readonly string[] | undefined;
  } | undefined;
}

/**
 * [CMD-44] Saves an edit made in the row: a typed value replaces the field's own value (tags and
 * multi-select options are added), a removed tint clears its field (Inbox and Someday inherit again).
 */
export async function editTaskInRowTx(tx: Tx, ctx: CoreContext, schema: Schema, id: string, edit: RowEdit): Promise<void> {
  const v = edit.values ?? { tags: [], props: {} };
  const cleared = new Set(edit.clear?.fields ?? []);
  const patch: TaskPatch = { title: edit.title };
  for (const f of ['do_date', 'due_date', 'deadline'] as const) {
    if (v[f]) patch[f] = v[f];
    else if (cleared.has(f)) patch[f] = null;
  }
  await updateTaskTx(tx, ctx, id, patch);
  for (const f of ['inbox', 'someday'] as const) {
    if (v[f]) await setFlagTx(tx, ctx, id, f, true);
    else if (cleared.has(f)) await setFlagTx(tx, ctx, id, f, null);
  }
  const dropped = new Set(edit.clear?.tags ?? []);
  if (v.tags.length || dropped.size) {
    await setTagsTx(tx, ctx, id, [...(await tagsOf(ctx, id)).filter((t) => !dropped.has(t)), ...v.tags]);
  }
  const task = schema.properties.some((p) => p.type === 'multi_select' && p.key in v.props) ? await getTask(ctx, schema, id) : undefined;
  for (const p of schema.properties) {
    if (p.key in v.props) {
      let value = v.props[p.key];
      if (p.type === 'multi_select' && !cleared.has(p.key)) {
        const own = task?.[`${p.key}__own`];
        const had = typeof own === 'string' && own ? (JSON.parse(own) as string[]) : [];
        value = [...new Set([...had, ...(value as string[])])];
      }
      await setPropertyTx(tx, ctx, schema, id, p.key, value);
    } else if (cleared.has(p.key)) await setPropertyTx(tx, ctx, schema, id, p.key, null);
  }
}
