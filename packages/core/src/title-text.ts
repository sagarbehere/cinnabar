// [CMD-30] B-109: the one way text names a task by its title (a toast, a question, a notice, a problem): quoted, and cut
// short, so a long title doesn't fill a toast on the phone and what follows it ("and 3 subtasks") stays in view. Wording
// is core's, so every device says it alike (as `plural`).

/** How many characters of a title text shows before it cuts it at a word. */
export const TITLE_IN_TEXT = 30;

/** A title as text names it: “Buy milk”; a longer one cut at a word, “Plan the quarterly offsite with…”. */
export function quotedTitle(title: string): string {
  const chars = Array.from(title); // by code point: an emoji is never cut in half
  if (chars.length <= TITLE_IN_TEXT) return `“${title}”`;
  const head = chars.slice(0, TITLE_IN_TEXT + 1).join('');
  const space = head.lastIndexOf(' ');
  const cut = space >= TITLE_IN_TEXT / 2 ? head.slice(0, space) : chars.slice(0, TITLE_IN_TEXT).join(''); // a word, unless the last starts too early
  return `“${cut.trimEnd()}…”`;
}
