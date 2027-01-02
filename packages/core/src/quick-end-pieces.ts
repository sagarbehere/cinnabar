// [CMD-38] [CMD-40] [CMD-60] Quick entry's stage two, the plain words at either end of the text: at its end, read back piece
// by piece (a repeat, a date, `due …`, a property, `tag …`, Inbox, Someday) through the markers there; at its start, read
// forward (a repeat, a date, `due …`, ADR 268); then which pieces left of the end's count.
import { DATE_FIELD_OF_WORD, isDateWord, isFlagField, foldCase } from '@cinnabar/filter';
import { endsInFiller, parseOpeningDate } from './dates';
import { readRepeatValue, repeatPiece, REPEAT_WORDS } from './quick-repeat';
import {
  builtin,
  isLiteral,
  MAX_DATE_WORDS,
  namesItsDate,
  readDateValue,
  readValue,
  REPEAT_FIELD,
  tokenAt,
  tryLengths,
  words,
  type Piece,
  type Scan,
} from './quick-scan';

/** Tokens [i, j) hold no marker and no part kept as text. */
const plain = (s: Scan, marked: readonly Piece[], i: number, j: number) => {
  for (let k = i; k < j; k++) if (marked.some((m) => m.i <= k && k < m.j)) return false;
  return !isLiteral(s, i, j);
};

/** A piece from token i to `stop` that sets `field` to `value`. */
const pieceTo = (i: number, stop: number, field: string, value: unknown): Piece => ({
  i,
  j: stop,
  field,
  value,
  counts: true,
});

/** [CMD-38] The date a word names (`due`, `deadline`). */
const dateNamedBy = (w: string) => (namesItsDate(w) && isDateWord(w) ? DATE_FIELD_OF_WORD[w] : undefined);

/** [CMD-38] The built-ins' words at token i that end exactly at `stop`: `inbox`, `someday`, `tag x`, `due …`, `deadline …`. */
function wordPieces(s: Scan, i: number, stop: number): Piece[] {
  const w = tokenAt(s, i).word;
  const read = (field: string) => readValue(s, builtin(field), { i: i + 1, stop, exact: true });
  const out: Piece[] = [];
  if (i === stop - 1 && isFlagField(w)) out.push(pieceTo(i, stop, w, true));
  const tag = w === 'tag' && i === stop - 2 ? read('tags') : undefined;
  if (tag) out.push(pieceTo(i, stop, 'tags', tag.value));
  const field = dateNamedBy(w);
  const date = field && i + 1 < stop ? read(field) : undefined;
  if (field && date) out.push(pieceTo(i, stop, field, date.value));
  return out;
}

/** [CMD-38] A property named at token i with its value, and a date phrase (the do date), each ending exactly at `stop`. */
function propertyAndDatePieces(s: Scan, i: number, stop: number): Piece[] {
  const out: Piece[] = [];
  for (const f of s.fields) {
    if (!f.property) continue;
    const parts = foldCase(f.name).trim().split(/\s+/);
    if (i + parts.length >= stop || words(s, i, i + parts.length) !== parts.join(' ')) continue;
    const r = readValue(s, f, { i: i + parts.length, stop, exact: true });
    if (r) out.push(pieceTo(i, stop, f.key, r.value));
  }
  const w = tokenAt(s, i).word;
  const d = stop - i <= MAX_DATE_WORDS && !namesItsDate(w) ? readDateValue(s, words(s, i, stop)) : undefined;
  if (d) out.push(pieceTo(i, stop, 'do_date', d));
  return out;
}

/** [CMD-38] [CMD-60] The pieces a word at token i starts that end exactly at `stop`, in the order they are preferred: a repeat first. */
function piecesFrom(s: Scan, i: number, stop: number): Piece[] {
  const repeat = repeatPiece(s, i, stop);
  return [...(repeat ? [repeat] : []), ...wordPieces(s, i, stop), ...propertyAndDatePieces(s, i, stop)];
}

/** How far back a piece can start: a repeat's words, or a property's name and its date. */
const PIECE_WORDS = Math.max(REPEAT_WORDS, MAX_DATE_WORDS + 4);

/** [CMD-38] The longest piece ending exactly at `stop` that touches no marker. */
function pieceEndingAt(s: Scan, marked: readonly Piece[], stop: number): Piece | undefined {
  let best: Piece | undefined;
  for (let i = stop - 1; i >= 0 && stop - i <= PIECE_WORDS; i--) {
    for (const p of piecesFrom(s, i, stop)) if (plain(s, marked, p.i, p.j) && (!best || p.i < best.i)) best = p;
  }
  return best;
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

/** [CMD-38] [CMD-60] The piece a word at token i starts, the longest that ends by `stop`: a repeat, `due …`, or a date that names a day. */
function pieceStartingAt(s: Scan, i: number, stop: number): Piece | undefined {
  const w = tokenAt(s, i).word;
  const at = { i, stop, exact: false };
  const repeat = w === 'every' && !s.ctx.noRepeat ? readRepeatValue(s, at) : undefined;
  if (repeat) return pieceTo(i, repeat.next, REPEAT_FIELD, repeat.value);
  const named = dateNamedBy(w);
  const date = named
    ? readValue(s, builtin(named), { ...at, i: i + 1 })
    : tryLengths(at, MAX_DATE_WORDS, (n) => {
        const phrase = words(s, i, i + n);
        return endsInFiller(phrase) ? undefined : parseOpeningDate(phrase, s.ctx.today, s.ctx.weekStart);
      });
  return date && pieceTo(i, date.next, named ?? 'do_date', date.value);
}

/**
 * [CMD-38] [CMD-40] ADR 268: the pieces at the start of the text, working forward through the markers there, up to token
 * `stop`. A second value for a field already read there is title text and stops it ("/do fri sunday roast").
 */
function startPieces(s: Scan, marked: readonly Piece[], stop: number): Piece[] {
  const out: Piece[] = [];
  const byFirst = new Map(marked.map((m) => [m.i, m]));
  const had = new Set<string>();
  for (let i = 0; i < stop;) {
    const m = byFirst.get(i);
    let limit = i;
    while (limit < stop && plain(s, marked, limit, limit + 1)) limit++;
    const p = m ? undefined : pieceStartingAt(s, i, limit);
    const read = p ?? m;
    if (!read?.counts || (p && had.has(p.field))) break; // title text, or an unfinished marker
    if (p) out.push(p);
    had.add(read.field);
    i = read.j;
  }
  return out;
}

/**
 * [CMD-38] [CMD-40] Stage two: the words at the end, working back, through the markers there; then the words at the start
 * and the markers left of the end's, right to left. The plain pieces at each end, and every piece that counts.
 */
export function endPieces(s: Scan, marked: readonly Piece[]): { start: Piece[]; end: Piece[]; counted: Set<Piece> } {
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
    const p = pieceEndingAt(s, marked, stop); // the longest piece: "review fri 5pm" is the property's date and time
    if (!p || !accept(p)) break;
    counted.add(p);
    end.push(p);
    stop = p.i;
  }
  const start = startPieces(s, marked, stop);
  for (const p of [...marked.filter((m) => m.j <= stop), ...start].sort((a, b) => b.i - a.i))
    if (accept(p)) counted.add(p);
  return { start, end, counted };
}
