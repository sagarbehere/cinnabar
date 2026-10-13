// ADR 094: a raw `sql` fragment's tokens (`scanSql`) as the lexemes `sql-grammar.ts` parses: spaces
// dropped, the scanner's one-character "other" tokens joined into numbers and operators.
import type { SqlToken } from './sql';

/** A fragment the app won't send to SQLite; its message says why, for the editor. */
export class Refused extends Error {}

export type Lexeme = { kind: 'num' | 'str' | 'name' | 'param' | 'op'; text: string; quoted?: boolean; value?: string };

const OPERATORS = ['||', '<<', '>>', '<=', '>=', '==', '!=', '<>', '(', ')', ',', '.', '+', '-', '*', '/', '%', '&', '|', '~', '<', '>', '='];
const NUMBER = /^(?:\d+(?:\.\d+)?|\.\d+)/;

/** The other tokens' text, joined where they touch, as numbers and operators. */
function splitOther(run: string, touchesName: boolean, out: Lexeme[]): void {
  let rest = run;
  while (rest) {
    const n = NUMBER.exec(rest)?.[0];
    if (n) {
      if (n.length === rest.length && touchesName) throw new Refused('Write numbers as 12 or 1.5.');
      out.push({ kind: 'num', text: n });
      rest = rest.slice(n.length);
      continue;
    }
    const op = OPERATORS.find((o) => rest.startsWith(o));
    if (!op) throw new Refused(`“${rest[0]}” can’t be read here.`);
    out.push({ kind: 'op', text: op });
    rest = rest.slice(op.length);
  }
}

/** A string, a name or a parameter as its lexeme. */
function single(t: SqlToken): Lexeme {
  if (t.kind === 'string') return { kind: 'str', text: t.text, value: t.text.slice(1, -1).split("''").join("'") };
  if (t.kind === 'name') return { kind: 'name', text: (t.quoted ? t.name : t.text).toLowerCase(), quoted: t.quoted };
  if (t.kind === 'param') return { kind: 'param', text: t.text };
  throw new Refused('The SQL fragment can’t be read.'); // comments and open quotes: the shape check names them first
}

const isSpace = (t: SqlToken | undefined) => t?.kind === 'other' && /\s/.test(t.text);

/** The fragment as lexemes: spaces dropped, other characters joined into numbers and operators. */
export function lex(tokens: readonly SqlToken[]): Lexeme[] {
  const out: Lexeme[] = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i] as SqlToken;
    if (isSpace(t)) continue;
    if (t.kind !== 'other') {
      out.push(single(t));
      continue;
    }
    let run = t.text;
    while (tokens[i + 1]?.kind === 'other' && !isSpace(tokens[i + 1])) run += (tokens[++i] as SqlToken).text;
    splitOther(run, tokens[i + 1]?.kind === 'name' && tokens[i + 1]?.start === (tokens[i] as SqlToken).end, out);
  }
  return out;
}

/**
 * Whether SQLite may read a GROUP BY or ORDER BY term as a column's position: a number in any
 * parentheses, behind + or -, with COLLATE after it (measured 2026-10-13; SQLite refuses a whole one
 * outside 1…N). Every such term is refused, reals too: stricter than SQLite, as ADR 094 allows.
 */
export function isPosition(term: readonly Lexeme[]): boolean {
  const rest = term.filter((l) => !(l.kind === 'op' && ['(', ')', '+', '-'].includes(l.text)));
  const [first, collate] = rest;
  return first?.kind === 'num' && (rest.length === 1 || (rest.length === 3 && collate?.kind === 'name' && !collate.quoted && collate.text === 'collate'));
}
