/**
 * Code the formatter broke over lines, read as one line (ADR 215). Prettier breaks a call, a list, an object, an
 * arrow's body or an operand that would pass 120 columns: an opening line, the lines after it indented further, then
 * (for a bracket) a closing line at the opening line's indent. The line-based checks (the ownership signatures) read
 * each such piece as one line too, so a pattern written for the one-line form still finds the broken one.
 */

export interface BrokenLines {
  /** The opening line's index. */
  start: number;
  /** The last line's index (the closing bracket's, when it has one). */
  end: number;
  /** The lines from `start` to `end`, each trimmed, joined by a space; comment lines left out. */
  text: string;
  /** The indexes of the lines `text` is made of (the comment lines left out). */
  parts: number[];
}

/**
 * How many lines one piece is read across: enough for a call's few arguments, not a whole function. A list (`[` ending
 * its first line) is read to its closing bracket however long, so a long list of ids is still one line.
 */
const MAX_LINES = 8;

const indent = (line: string): number => line.length - line.trimStart().length;
/** A comment line: `//`, `/*`, a doc comment's `*`, or a template's `<!--`. */
const isComment = (trimmed: string): boolean => /^(\/\/|\/\*|\*|<!--)/.test(trimmed);
/** A `{` that opens a block (a function's, an `if`'s, a class's), not an object literal: never read as one line. */
const opensBlock = (trimmed: string): boolean =>
  trimmed.endsWith('{') && !/(?:[=:(,[?]|\breturn|\?\?|\|\||&&)\s*\{$/.test(trimmed);

const cache = new WeakMap<readonly string[], BrokenLines[]>();

/** Whether line `start` opens a piece: code (not a comment, not a block's `{`) with the next line indented further. */
function opensPiece(lines: readonly string[], start: number): boolean {
  const opening = (lines[start] as string).trim();
  const next = lines[start + 1];
  if (!opening || isComment(opening) || opensBlock(opening)) return false;
  return next !== undefined && next.trim() !== '' && indent(next) > indent(lines[start] as string);
}

/** The last line of the piece line `start` opens. */
function pieceEnd(lines: readonly string[], start: number): number {
  const line = lines[start] as string;
  const cap = line.trim().endsWith('[') ? Infinity : MAX_LINES;
  const room = (end: number) => end - start + 1 < cap && !opensBlock((lines[end] as string).trim());
  const inside = (l: string | undefined) => l !== undefined && l.trim() !== '' && indent(l) > indent(line);
  let end = start + 1;
  // A function's body inside it (a handler passed to a call, an object's method) ends it at that body's first line:
  // what follows is code of its own, read line by line.
  while (room(end) && inside(lines[end + 1])) end++;
  const closing = lines[end + 1];
  const closes = closing !== undefined && indent(closing) === indent(line) && /^[)\]}]/.test(closing.trim());
  return room(end) && closes ? end + 1 : end;
}

/** Every piece of `lines` broken over lines, the shortest first (so a piece inside another comes before it). */
export function brokenLines(lines: readonly string[]): BrokenLines[] {
  const known = cache.get(lines);
  if (known) return known;
  const found: BrokenLines[] = [];
  lines.forEach((_, start) => {
    if (!opensPiece(lines, start)) return;
    const end = pieceEnd(lines, start);
    const parts = lines.slice(start, end + 1).flatMap((l, k) => (isComment(l.trim()) ? [] : [start + k]));
    found.push({ start, end, text: pieceText(lines, parts), parts });
  });
  found.sort((a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start);
  cache.set(lines, found);
  return found;
}

/** The given lines of `lines`, each trimmed, joined by a space: a piece's text, or a piece's without some of its lines. */
export const pieceText = (lines: readonly string[], parts: readonly number[]): string =>
  parts.map((k) => (lines[k] as string).trim()).join(' ');

/** A piece's text where its first line was, at that line's indent (a check that reads indents, or pieces, again). */
export const atIndent = (lines: readonly string[], b: BrokenLines, text: string): string =>
  ' '.repeat(indent(lines[b.start] as string)) + text;
