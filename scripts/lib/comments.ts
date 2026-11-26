// The one comment stripper for checks that read code (review F2 of 1f287bd): a call or a text in a comment isn't one.

/**
 * The text with its comments blanked (`//`, `/* *\/`, `<!-- -->`), strings, template literals and regex literals kept
 * (a quote or `//` inside a regex is the regex's).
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
    else if (c === '/' && regexMayStart(out)) {
      const end = regexEnd(text, i);
      if (end !== null) {
        out += text.slice(i, end);
        i = end - 1;
        continue;
      }
    }
    out += c;
  }
  return out;
}

/** The words after which a `/` starts a regex, not a division. */
const BEFORE_REGEX_WORDS = /(?:^|[^\w$])(?:return|typeof|case|in|of|new|delete|void|throw|yield|await|else|do)$/;

/**
 * Whether a `/` here starts a regex literal: after nothing, an operator or an opening bracket or one of
 * `BEFORE_REGEX_WORDS`, never after a value (a name, a number, a closing bracket), where it divides.
 */
function regexMayStart(before: string): boolean {
  const code = before.trimEnd();
  return code === '' || /[(,=:[!&|?{};+\-*%<>~^]$/.test(code) || BEFORE_REGEX_WORDS.test(code);
}

/** Where the regex literal opened at `start` ends (after its flags), or null if its line ends first (not a regex). */
function regexEnd(text: string, start: number): number | null {
  let inClass = false;
  for (let k = start + 1; k < text.length; k++) {
    const c = text[k]!;
    if (c === '\n') return null;
    if (c === '\\') k++;
    else if (c === '[') inClass = true;
    else if (c === ']') inClass = false;
    else if (c === '/' && !inClass) {
      let end = k + 1;
      while (end < text.length && /[a-z]/.test(text[end]!)) end++;
      return end;
    }
  }
  return null;
}
