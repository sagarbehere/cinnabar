// [FILT-11] [FILT-18] [FILT-19] One SQL scanner (R-08): every reader of a raw `sql` fragment (the
// validator, the date-name binder, the editor's "Show SQL", the rename of a key inside raw SQL) walks
// these tokens, so they can't disagree about what is a string, a name, a parameter or a comment.
// Storage keeps its own placeholder splitter (it can't import filter) and checks it against the same
// corpus (`tests/integration/sql-scanners.test.ts`).

/** One piece of a fragment; `text` is exactly `sql.slice(start, end)`, so the tokens rebuild the fragment. */
export type SqlToken =
  /** `'…'`, with `''` inside. */
  | { kind: 'string'; text: string; start: number; end: number }
  /** A name: bare (`estimate`, also keywords and functions) or quoted (`"Estimate"`, `` `x` ``, `[x]`), `name` unquoted. */
  | { kind: 'name'; text: string; start: number; end: number; name: string; quoted: boolean }
  /** `?`, `:today`, `@x`, `$x`. */
  | { kind: 'param'; text: string; start: number; end: number }
  /** `-- …` or `/* … *\/`. */
  | { kind: 'comment'; text: string; start: number; end: number }
  /** A quote with no end: the rest of the fragment. */
  | { kind: 'unterminated'; text: string; start: number; end: number }
  /** Anything else, one character at a time: spaces, digits, operators, brackets. */
  | { kind: 'other'; text: string; start: number; end: number };

const WORD_START = /[A-Za-z_]/;
const WORD = /[A-Za-z0-9_]/;

/** End (exclusive) of a quoted run starting at `i`, or -1 if it never closes. A doubled quote escapes itself; `[…]` doesn't. */
function quoteEnd(sql: string, i: number): number {
  const close = sql[i] === '[' ? ']' : (sql[i] as string);
  let j = i + 1;
  for (;;) {
    if (j >= sql.length) return -1;
    if (sql[j] !== close) j++;
    else if (close !== ']' && sql[j + 1] === close) j += 2;
    else return j + 1;
  }
}

const wordEnd = (sql: string, i: number) => {
  let j = i;
  while (j < sql.length && WORD.test(sql[j] as string)) j++;
  return j;
};

function commentEnd(sql: string, i: number): number {
  if (sql[i] === '-') {
    const nl = sql.indexOf('\n', i);
    return nl === -1 ? sql.length : nl;
  }
  const close = sql.indexOf('*/', i + 2);
  return close === -1 ? sql.length : close + 2;
}

type Scanned = { kind: SqlToken['kind']; end: number };

/** A quoted run or a comment at `i`, or undefined. */
function delimitedAt(sql: string, i: number): Scanned | undefined {
  const ch = sql[i] as string;
  const next = sql[i + 1] ?? '';
  if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
    const end = quoteEnd(sql, i);
    return end === -1 ? { kind: 'unterminated', end: sql.length } : { kind: ch === "'" ? 'string' : 'name', end };
  }
  return (ch === '-' && next === '-') || (ch === '/' && next === '*') ? { kind: 'comment', end: commentEnd(sql, i) } : undefined;
}

/** The token at `i`, as its kind and end; the caller slices the text. */
function tokenAt(sql: string, i: number): Scanned {
  const delimited = delimitedAt(sql, i);
  if (delimited) return delimited;
  const ch = sql[i] as string;
  const next = sql[i + 1] ?? '';
  if (ch === '?') return { kind: 'param', end: i + 1 };
  if ((ch === ':' || ch === '@' || ch === '$') && WORD_START.test(next)) return { kind: 'param', end: wordEnd(sql, i + 1) };
  if (WORD_START.test(ch)) return { kind: 'name', end: wordEnd(sql, i) };
  return { kind: 'other', end: i + 1 };
}

/** A quoted name without its quotes, a doubled quote made single. */
function unquote(text: string): string {
  if (text[0] === '[') return text.slice(1, -1);
  const q = text[0] as string;
  return text.slice(1, -1).split(q + q).join(q);
}

/** The fragment as tokens, in order; joined, their texts are the fragment. */
export function scanSql(sql: string): SqlToken[] {
  const out: SqlToken[] = [];
  let i = 0;
  while (i < sql.length) {
    const { kind, end } = tokenAt(sql, i);
    const text = sql.slice(i, end);
    if (kind === 'name') {
      const quoted = !WORD_START.test(text[0] as string);
      out.push({ kind, text, start: i, end, name: quoted ? unquote(text) : text, quoted });
    } else out.push({ kind, text, start: i, end });
    i = end;
  }
  return out;
}
