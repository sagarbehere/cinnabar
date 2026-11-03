// [CMD-30] B-109: the one way text names a task by its title (a toast, a question, a notice, a problem): quoted, and cut
// short, so a long title doesn't fill a toast on the phone and what follows it ("and 3 subtasks") stays in view. Wording
// is core's, so every device says it alike (as `plural`).

/** How many characters of a title text shows before it cuts it at a word. */
export const TITLE_IN_TEXT = 30;

/** A title as text names it: “Buy milk”; a longer one cut at the last word that fits, “Plan the quarterly offsite…”, or at TITLE_IN_TEXT characters when that word starts in the first half. */
export function quotedTitle(title: string): string {
  const chars = Array.from(title); // by code point: an emoji is never cut in half
  if (chars.length <= TITLE_IN_TEXT) return `“${title}”`;
  const space = chars.slice(0, TITLE_IN_TEXT + 1).lastIndexOf(' '); // in characters, as the length (review F3 of bab4cd5)
  const cut = chars.slice(0, space >= TITLE_IN_TEXT / 2 ? space : TITLE_IN_TEXT).join(''); // a word, unless the last starts too early
  return `“${cut.trimEnd()}…”`;
}
