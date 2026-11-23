// [PROP-08] [PROP-24] A sentence of core's that names one piece of code (a property's key) between backticks, beside
// the person's own text (view names), shown with that one piece as code. Only the first pair of backticks is code:
// what follows is the person's, where a backtick or a brace is their own text (unlike help text, [UI-60]).

/** The sentence split around its first `code` span; all of it plain text when it has no closed pair. */
export function codeSpan(text: string): { before: string; code: string | null; after: string } {
  const [before = '', code, ...after] = text.split('`');
  if (code === undefined || after.length === 0) return { before: text, code: null, after: '' };
  return { before, code, after: after.join('`') };
}
