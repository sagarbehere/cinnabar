// [DATA-68] [UI-68] A name is one line: a field that edits one (the entry's text, a task's title in its pane) may wrap a
// long one over several lines, but a line break or tab typed, pasted or dictated becomes a space as it arrives, by core's
// rule (`flattenLines`), the caret kept where it was, so what is on screen is what is stored.
import { flattenLines } from '@cinnabar/core';

/** `text` on one line by core's rule, and where the caret at `caret` is then. */
export function oneLine(text: string, caret: number): { text: string; caret: number } {
  const flat = flattenLines(text);
  if (flat === text) return { text, caret };
  // before what follows the caret, flattened too: spaces typed before a break join its one space
  const after = flattenLines(text.slice(caret)).trimStart().length;
  return { text: flat, caret: Math.min(flattenLines(text.slice(0, caret)).length, flat.length - after) };
}

/** [DATA-68] Puts a field's text on one line as the person types, the caret kept; returns the text. */
export function flattenTyped(el: HTMLInputElement | HTMLTextAreaElement): string {
  const flat = oneLine(el.value, el.selectionStart ?? el.value.length);
  if (flat.text !== el.value) {
    el.value = flat.text;
    el.setSelectionRange(flat.caret, flat.caret);
  }
  return flat.text;
}
