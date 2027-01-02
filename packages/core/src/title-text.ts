// [CMD-30] [UI-72] B-109: the one way text names a task by its title, or a value set (a toast, a question, a notice, a problem):
// cut short, so a long one doesn't fill a toast and what follows it ("and 3 subtasks") stays in view; a title quoted.
// Wording is core's, so every device says it alike (as `plural`).

/** How many characters of a title or a value text shows before it cuts it at a word. */
export const TITLE_IN_TEXT = 30;

/** Text as a message names it, on one line: whole, or cut at the last word that fits, “Plan the quarterly offsite…”, or at TITLE_IN_TEXT characters when that word starts in the first half. */
export function shortText(text: string): string {
  const line = text.replace(/\s+/g, ' ');
  const chars = Array.from(line); // by code point: an emoji is never cut in half
  if (chars.length <= TITLE_IN_TEXT) return line;
  const space = chars.slice(0, TITLE_IN_TEXT + 1).lastIndexOf(' '); // in characters, as the length (review F3 of bab4cd5)
  const cut = chars.slice(0, space >= TITLE_IN_TEXT / 2 ? space : TITLE_IN_TEXT).join(''); // a word, unless the last starts too early
  return `${cut.trimEnd()}…`;
}

/** A title as text names it: “Buy milk”; a longer one cut (`shortText`). */
export const quotedTitle = (title: string): string => `“${shortText(title)}”`;
