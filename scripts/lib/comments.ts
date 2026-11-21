// The one comment stripper for checks that read code (review F2 of 1f287bd): a call or a text in a comment isn't one.

/**
 * The text with its comments blanked (`//`, `/* *\/`, `<!-- -->`), strings and template literals kept.
 * Line breaks stay, so a line number still points at the line.
 */
export function withoutComments(text: string): string {
  const blank = (s: string) => s.replace(/[^\n]/g, ' ');
  const closes: [string, string][] = [
    ['//', '\n'],
    ['/*', '*/'],
    ['<!--', '-->'],
  ];
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!;
    if (quote) {
      out += c;
      if (c === '\\') out += text[++i] ?? '';
      else if (c === quote) quote = null;
      continue;
    }
    const comment = closes.find(([open]) => text.startsWith(open, i));
    if (comment) {
      const [open, close] = comment;
      const at = text.indexOf(close, i + open.length);
      const stop = at === -1 ? text.length : close === '\n' ? at : at + close.length; // a line comment keeps its line break
      out += blank(text.slice(i, stop));
      i = stop - 1;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') quote = c;
    out += c;
  }
  return out;
}
