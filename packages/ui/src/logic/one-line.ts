// [UI-25] [UI-68] B-111: the entry's field wraps a long title over several lines, but a title is one line: a line break
// typed or pasted (a return the keys don't take, a pasted paragraph) becomes a space, the caret kept where it was.

/** `text` with each line break a space, and where the caret at `caret` is then. */
export function oneLine(text: string, caret: number): { text: string; caret: number } {
  if (!/[\r\n]/.test(text)) return { text, caret };
  const flat = (s: string) => s.replace(/\r\n|\r|\n/g, ' ');
  const before = flat(text.slice(0, caret));
  return { text: before + flat(text.slice(caret)), caret: before.length };
}
