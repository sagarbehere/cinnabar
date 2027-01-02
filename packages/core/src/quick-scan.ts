// [CMD-36]–[CMD-40] Quick entry's reading of the text (ADR 039): its tokens, the fields it can set, and each field's value.
// Every stage reads it: the markers and the result (`quick-entry.ts`), the plain words at either end (`quick-end-pieces.ts`), a
// repeat (`quick-repeat.ts`).
import {
  findOption,
  isDateWord,
  normalizeTag,
  parseYesNo,
  QUICK_FIELDS,
  tagProblem,
  type QuickBuiltin,
  foldCase,
} from '@cinnabar/filter';
import { endsInFiller, parseDateTimePhrase, type TypedDate } from './dates';
import { compareOrder } from './ordering';
import type { PropertyDef } from './query';
import { parseValue } from './values';

/** A field quick entry can set: the built-ins and every custom property ([CMD-37]). */
export interface QuickField {
  /** `do_date`, `due_date`, `deadline`, `tags`, `inbox`, `someday`, `repeats`, or a property's key. */
  key: string;
  name: string;
  /** Words that name it after `/` besides its name ("do", "tag", a property's key). */
  aliases: readonly string[];
  /** What it holds, as the `/` menu shows it ([CMD-43]); `repeat`, a repeat phrase ([CMD-60]). */
  kind: 'date' | 'tags' | 'yes' | 'repeat' | PropertyDef['type'];
  property?: PropertyDef;
}

/** [CMD-43] What a built-in holds, as the `/` menu shows it: a yes/no is "yes"; the catalogue names a repeat's own kind ([CMD-60]). */
const quickKind = (f: QuickBuiltin): QuickField['kind'] =>
  'kind' in f.quick ? f.quick.kind : f.type === 'boolean' ? 'yes' : f.type;

/** The built-ins quick entry sets, with its own words for them ([CMD-37]); names, words and kinds from the catalogue (ADR 068, R-119). */
const BUILTINS: readonly QuickField[] = QUICK_FIELDS.map((f) => ({
  key: f.name,
  name: f.label,
  aliases: f.quick.aliases,
  kind: quickKind(f),
}));
/**
 * [CMD-38] R-460: a word naming the date it sets (`due fri`, `deadline 3 oct`): a date's word but `do`, since the do date is
 * written as a bare date phrase. Neither is read as a do date or as filler (`due due fri`).
 */
export const namesItsDate = (w: string): boolean => w !== 'do' && isDateWord(w);

/** [CMD-37] A built-in's marker as quick entry reads it after `/` (`slashField`): its first alias, else its name; none for a field it doesn't set. */
export function quickMarker(key: string): string | undefined {
  const f = BUILTINS.find((b) => b.key === key);
  return f && `/${f.aliases[0] ?? f.name.toLowerCase()}`;
}

export const builtin = (key: string) => BUILTINS.find((f) => f.key === key) as QuickField;
/** [CMD-60] The field a repeat is typed for: the catalogue's entry whose quick kind is `repeat` (`repeats`). */
export const REPEAT_FIELD = (BUILTINS.find((f) => f.kind === 'repeat') as QuickField).key;

/** [CMD-43] The fields in the `/` menu's order: built-ins, then properties in Settings order. */
export function quickFields(properties: readonly PropertyDef[]): QuickField[] {
  const own = [...properties].sort(compareOrder);
  return [
    ...BUILTINS,
    ...own.map((p): QuickField => ({ key: p.key, name: p.name, aliases: [p.key], kind: p.type, property: p })),
  ];
}

export interface QuickEntryContext {
  properties: readonly PropertyDef[];
  /** YYYY-MM-DD. */
  today: string;
  /** [DATA-27] 1 = Monday … 7 = Sunday: where "next week" starts ([CMD-21]). */
  weekStart: number;
  /** [CMD-41] Parts kept as text: nothing overlapping them is recognised. */
  literal?: readonly { start: number; end: number }[];
  /** [CMD-60] A done task's row edit: a repeat isn't read (it stays title text), as *Repeat…* isn't offered there ([CMD-58]). */
  noRepeat?: boolean | undefined;
}

/** [CMD-43] [CMD-60] The fields quick entry reads for a text: without Repeats where a repeat isn't read (`noRepeat`). */
export const fieldsFor = (properties: readonly PropertyDef[], noRepeat: boolean | undefined): QuickField[] =>
  quickFields(properties).filter((f) => !(noRepeat && f.kind === 'repeat'));

export interface Token {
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
    const trimmed = raw.startsWith('"')
      ? raw
      : /[ap]\.m\.,*$/i.test(raw)
        ? raw.replace(/,+$/, '')
        : raw.replace(/[.,]+$/, '');
    out.push({
      start: m.index,
      end: m.index + raw.length,
      word: foldCase(trimmed),
      wordEnd: m.index + (trimmed || raw).length,
    });
  }
  return out;
}

export const MAX_DATE_WORDS = 6;
/** The most words a duration takes (`1 hour 30 minutes`). */
const DURATION_WORDS = 4;

/** A value read from tokens [i, j): the value and where it ends. */
export type Read = { value: unknown; next: number };

/** The text, read once: its tokens, the fields it can set, and the parts kept as text. Every stage reads it. */
export interface Scan {
  text: string;
  ctx: QuickEntryContext;
  fields: QuickField[];
  tokens: Token[];
}

/** A recognised piece: tokens [i, j), the field and value it sets; `counts` false for an unfinished `/field`. */
export type Piece = {
  i: number;
  j: number;
  field: string;
  value: unknown;
  counts: boolean;
  /** Where its tint ends, when punctuation in its tokens goes with it untinted (`tomorrow:`, `tomorrow -`). */
  tintEnd?: number;
};

/** Where a value is read: from token `i`, ending before `stop`, or exactly there when `exact`. */
export interface ReadAt {
  i: number;
  stop: number;
  exact: boolean;
}

export const tokenAt = (s: Scan, i: number) => s.tokens[i] as Token;
export const words = (s: Scan, i: number, j: number) =>
  s.tokens
    .slice(i, j)
    .map((t) => t.word)
    .join(' ');
const unquote = (w: string) => (w.length >= 2 && w.startsWith('"') && w.endsWith('"') ? w.slice(1, -1) : undefined);

/** [CMD-41] Whether tokens [i, j) overlap a part kept as text. */
export function isLiteral(s: Scan, i: number, j: number): boolean {
  const a = s.tokens[i]?.start ?? 0;
  const b = s.tokens[j - 1]?.wordEnd ?? 0;
  return (s.ctx.literal ?? []).some((l) => l.start < b && a < l.end);
}

/** The longest of `max` words or fewer from `at.i` (ending before `at.stop`, or exactly there when `exact`) that `read` takes. */
export function tryLengths(at: ReadAt, max: number, read: (n: number) => unknown): Read | undefined {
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
 * [CMD-38] [CMD-39] A date field's value: the date with a time written right after it (`fri 5pm`, ADR 200 decision 9) as a
 * `TypedDate`, a built-in date's and a date property's alike ([PROP-27]).
 */
export function readDateValue(s: Scan, phrase: string): TypedDate | undefined {
  return parseDateTimePhrase(phrase, s.ctx.today, s.ctx.weekStart);
}

/** [CMD-39] The value of a field in tokens from `at.i`, ending before `at.stop`; `at.exact`: must end there. A repeat is `quick-repeat.ts`'s. */
export function readValue(s: Scan, f: QuickField, at: ReadAt): Read | undefined {
  const { i } = at;
  switch (f.kind) {
    case 'date':
      return tryLengths(at, MAX_DATE_WORDS, (n) => {
        const phrase = words(s, i, i + n);
        if (!at.exact && endsInFiller(phrase)) return undefined; // `/do fri at the gym`: "at" is the title's
        // "due" as filler would read `due due fri`.
        return namesItsDate(phrase.split(' ')[0] ?? '') ? undefined : readDateValue(s, phrase);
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
      return undefined; // 'yes' (a built-in yes/no takes no value), 'repeat' (read by `quick-repeat.ts`) and a type this version doesn't know
  }
}

/** The text read into tokens, with the fields it can set: what each stage takes. */
export const scan = (text: string, ctx: QuickEntryContext): Scan => ({
  text,
  ctx,
  fields: fieldsFor(ctx.properties, ctx.noRepeat),
  tokens: tokenize(text),
});
