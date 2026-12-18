// [DATA-08] [DATA-38] [FILT-17] Literal and tag syntax (R-03, ADR 071): what a stored value of each
// type may be, and what a tag may be. Filter owns it because [DATA-38] defines tags by the filter
// language (`#tag` stops at these characters); core wraps these to throw its own errors.
import { isIsoDate } from './dates';
import { DURATION_NEEDS } from './durations';
import { fixedWords, type FieldType, type SelectOption } from './fields';

/** [DATA-38] The characters a tag may not contain; the grammar's `TagChar` is the same set (a test checks). */
const NOT_IN_TAG = /[\s,()&|!#[\]"]/;

/** [DATA-08] "#Work" → "work": without the leading `#`s and spaces, trimmed, lower case; the same again when normalised twice. Empty when nothing is left. */
export const normalizeTag = (tag: string): string =>
  tag
    .replace(/^[#\s]+/, '')
    .trim()
    .toLowerCase();

/** [DATA-38] What's wrong with a tag, or null: "a space", "“&”". The tag is normalised first ([DATA-08]), so a leading `#` is fine. */
export function tagProblem(tag: string): string | null {
  const bad = NOT_IN_TAG.exec(normalizeTag(tag))?.[0];
  if (bad === undefined) return null;
  return /\s/.test(bad) ? 'a space' : `“${bad}”`;
}

/** [PROP-20] A typed number in the filter grammar's form only (its `Number`; Q70, ADR 071): digits, with a leading minus and a decimal part if any. */
const NUMBER = /^-?[0-9]+(?:\.[0-9]+)?$/;
export const parseNumber = (text: string): number | undefined => (NUMBER.test(text) ? Number(text) : undefined);
/** [PROP-20] A number as `parseNumber` reads it back: JavaScript's own text, with an exponent (`1e-7`, `1e+21`) written out in full. */
export function formatNumber(n: number): string {
  const s = String(n);
  const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(s);
  if (!m) return s;
  const [, sign = '', int = '', frac = '', exp = ''] = m;
  const e = Number(exp);
  // String() uses an exponent only from 1e21 up (more places than digits) and below 1e-6.
  return e > 0 ? `${sign}${int}${frac.padEnd(e, '0')}` : `${sign}0.${'0'.repeat(-e - 1)}${int}${frac}`;
}

/** [PROP-21] Typed yes/no: "yes", "no", "true", "false", in any case; undefined for anything else. */
export function parseYesNo(text: string): boolean | undefined {
  const t = text.trim().toLowerCase();
  return t === 'yes' || t === 'true' ? true : t === 'no' || t === 'false' ? false : undefined;
}

/** [PROP-21] A yes/no as people read it. */
export const formatYesNo = (v: boolean): string => (v ? 'yes' : 'no');

/** [PROP-20] An option by its label: exactly, else ignoring case and spacing when only one matches (R-02). */
export function findOption<T extends { label: string }>(options: readonly T[], label: string): T | undefined {
  const exact = options.find((o) => o.label === label);
  if (exact) return exact;
  const matches = options.filter((o) => looseLabel(o.label) === looseLabel(label));
  return matches.length === 1 ? matches[0] : undefined;
}

/**
 * Text with its case folded, as every case-blind match of what a person typed against a name or label compares it (an
 * option's label, a field's name, a picker's query, a device's name): the one fold, so a fuller one (Unicode's) changes
 * every such match at once (ADR 227 decision 4). The parsers of the app's own English words (dates, repeat phrases, the
 * recovery phrase's word list) and wording lower-cased for a sentence fold their ASCII text themselves.
 */
export const foldCase = (s: string): string => s.toLowerCase();

/** [PROP-20] A label as `findOption` compares it loosely: case and spacing ignored. Two options alike so can't both be found by it ([PROP-02]). */
export const looseLabel = (s: string): string => foldCase(s.trim()).split(/\s+/).join(' ');

/** A time of day, `HH:MM` ([DATA-02]). */
export const isTimeOfDay = (v: unknown): v is string => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** What a value of each type needs, as the end of "<field> needs …". */
const NEEDS: Partial<Record<FieldType, string>> = {
  text: 'text',
  long_text: 'text',
  url: 'text',
  number: 'a number',
  duration: DURATION_NEEDS,
  date: 'a date (YYYY-MM-DD)',
  timestamp: 'a date (YYYY-MM-DD)',
  time: 'a time (HH:MM)',
  boolean: 'yes or no',
  select: 'one of its options',
  multi_select: 'one of its options',
  tags: 'a tag, lowercase, without a leading "#"',
};

type Check = (v: unknown, options: readonly SelectOption[]) => boolean;
const isText: Check = (v) => typeof v === 'string';
const isOption: Check = (v, options) => typeof v === 'string' && options.some((o) => o.id === v);
const isDate: Check = (v) => isIsoDate(v);
/** [FILT-17] One of a fixed-words type's words ([DATA-06]: `open`, `done`). */
const isFixedWord = (type: FieldType, v: unknown): boolean => (fixedWords(type) as readonly unknown[]).includes(v);

/** Whether one stored element of a value of each type is valid ([FILT-17]; [DATA-12] options are stored by id). */
const VALID: Record<FieldType, Check> = {
  text: isText,
  long_text: isText,
  url: isText,
  number: (v) => typeof v === 'number' && Number.isFinite(v),
  duration: (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0,
  date: isDate,
  timestamp: isDate,
  time: isTimeOfDay,
  boolean: (v) => typeof v === 'boolean',
  status: (v) => isFixedWord('status', v),
  kind: (v) => isFixedWord('kind', v),
  // A stored tag is normalised; older tags with a space ([DATA-38] came later) are still tags.
  tags: (v) => typeof v === 'string' && v !== '' && normalizeTag(v) === v,
  select: isOption,
  multi_select: isOption,
  parent: () => false,
};

/** [DATA-38] Whether a stored tag can be written `#tag` in filter text: one word, already normalised. */
export const isTagWord = (v: string): boolean => v !== '' && normalizeTag(v) === v && tagProblem(v) === null;

/**
 * What one stored element of a value of `type` needs, or null when it is valid: `literalProblem('number', 'x')`
 * is "a number". Callers name the field: "Estimate needs a number." (core) or "estimate needs …" (filters).
 */
export const literalProblem = (type: FieldType, v: unknown, options: readonly SelectOption[] = []): string | null =>
  VALID[type](v, options) ? null : (NEEDS[type] ?? wordsNeeded(type) ?? 'a value it can hold');

/** [FILT-17] What a fixed-words type needs: "open or done". */
const wordsNeeded = (type: FieldType): string | undefined => fixedWords(type)?.join(' or ');
