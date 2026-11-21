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
}

/** How many lines one piece is read across: enough for a call's few arguments or a short list, not a whole function. */
const MAX_LINES = 8;

const indent = (line: string): number => line.length - line.trimStart().length;
const isComment = (trimmed: string): boolean => /^(\/\/|\/\*|\*)/.test(trimmed);
/** A `{` that opens a block (a function's, an `if`'s, a class's), not an object literal: never read as one line. */
const opensBlock = (trimmed: string): boolean =>
  trimmed.endsWith('{') && !/(?:[=:(,[?]|\breturn|\?\?|\|\||&&)\s*\{$/.test(trimmed);

const cache = new WeakMap<readonly string[], BrokenLines[]>();

/** Every piece of `lines` broken over lines, the shortest first (so a piece inside another comes before it). */
export function brokenLines(lines: readonly string[]): BrokenLines[] {
  const known = cache.get(lines);
  if (known) return known;
  const found: BrokenLines[] = [];
  lines.forEach((line, start) => {
    const opening = line.trim();
    const next = lines[start + 1];
    if (!opening || isComment(opening) || opensBlock(opening) || !next?.trim() || indent(next) <= indent(line)) return;
    let end = start + 1;
    const inside = (l: string | undefined) => l !== undefined && l.trim() !== '' && indent(l) > indent(line);
    // A function's body inside it (a handler passed to a call, an object's method) ends it at that body's first line:
    // what follows is code of its own, read line by line.
    while (end - start + 1 < MAX_LINES && !opensBlock((lines[end] as string).trim()) && inside(lines[end + 1])) end++;
    const closing = lines[end + 1];
    if (
      end - start + 1 < MAX_LINES &&
      !opensBlock((lines[end] as string).trim()) &&
      closing !== undefined &&
      indent(closing) === indent(line) &&
      /^[)\]}]/.test(closing.trim())
    )
      end++;
    const text = lines
      .slice(start, end + 1)
      .map((l) => l.trim())
      .filter((l) => !isComment(l))
      .join(' ');
    found.push({ start, end, text });
  });
  found.sort((a, b) => a.end - a.start - (b.end - b.start) || a.start - b.start);
  cache.set(lines, found);
  return found;
}
