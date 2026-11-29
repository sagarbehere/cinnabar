/**
 * A video's words (docs/video.md, "Captions" and "Structure"): each sentence is written once, as the caption reads it
 * (⌘K, ⇧N, cinnabar.app, to-do), and the voice's text is derived from it by rules, so the two never drift; the script's
 * limits on words; and a caption broken into lines.
 */
import { CAPTIONS, WORDS } from './pacing';

/** A sentence: as written (its caption), and, when the voice needs a pause the caption doesn't show, as said. */
export type Line = string | { text: string; say: string };

/** The rules that turn written text into what the voice says, in order. */
const SPOKEN_RULES: readonly (readonly [RegExp, string])[] = [
  [/⌘(\S)/g, 'Command $1'],
  [/⇧(\S)/g, 'Shift $1'],
  [/⌥(\S)/g, 'Option $1'],
  [/⏎/g, 'Enter'],
  [/\bCtrl\b/g, 'Control'],
  [/\b([a-z0-9-]+)\.(app|com|org|dev|net)\b/g, '$1 dot $2'],
  [/\b([Tt])o-do\b/g, '$1oo do'], // Ava drops the T of "to-do" and "to do"; "too do" she says clearly (the owner, 2026-11-29)
  [/(\p{L})-(\p{L})/gu, '$1 $2'], // sign-up, end-to-end: said as two words
  [/ & /g, ' and '],
];

/** Written text as the voice says it: `Press ⌘K` → `Press Command K`, `cinnabar.app` → `cinnabar dot app`. */
export function spokenText(written: string): string {
  return SPOKEN_RULES.reduce((s, [re, to]) => s.replace(re, to), written);
}

/** A line's caption. */
export const captionOf = (line: Line): string => (typeof line === 'string' ? line : line.text);

/** The words, letters and digits only, lower case, an apostrophe keeping its word whole: what a mark or a capital doesn't change. */
const bare = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean);

/**
 * What the voice says for a line: the derived text, or the line's own `say`, which may differ only in its marks (a
 * comma for a pause); one that says other words throws, since the caption would no longer match the voice.
 */
export function sayOf(line: Line): string {
  if (typeof line === 'string') return spokenText(line);
  const derived = spokenText(line.text);
  const said = spokenText(line.say);
  if (bare(derived).join(' ') !== bare(said).join(' '))
    throw new Error(`“${line.say}” says other words than its caption “${line.text}” (as said: “${derived}”)`);
  return said;
}

/** The words a line speaks. */
export const wordCount = (said: string): number => bare(said).length;

/** Words a caption line never ends on: articles, conjunctions, prepositions, a possessive (subtitle practice). */
const FUNCTION_WORDS = new Set(
  'a an the and or but so to of in on at for with by from as into that your my our its'.split(' '),
);

/** Words that open a relative clause: a break before one reads best after punctuation (the v3 review, cue 2). */
const RELATIVE = new Set(['that', 'which', 'who']);

/**
 * How bad a break before word `i` is: after punctuation best; ending the first line on a function word never (unless
 * nothing else fits); before a relative clause next; before a function word (a phrase's start) better than elsewhere;
 * then the more even, the better.
 */
function breakCost(words: readonly string[], i: number, lines: readonly [string, string]): number {
  const last = (words[i - 1] as string).toLowerCase();
  const next = (words[i] as string).toLowerCase();
  const afterMark = /[,.?!;:]$/.test(last);
  return (
    (FUNCTION_WORDS.has(last.replace(/[^\p{L}]/gu, '')) ? 1000 : 0) +
    (afterMark ? 0 : 60) +
    (afterMark || FUNCTION_WORDS.has(next) ? 0 : 20) -
    (!afterMark && RELATIVE.has(next) ? 30 : 0) +
    Math.abs(lines[0].length - lines[1].length)
  );
}

/**
 * A caption broken into lines of at most `width` characters (docs/video.md, "Captions"): one line when it fits; else
 * two, at the break `breakCost` finds best; else as many as greedy filling needs.
 */
export function wrapCaption(text: string, width: number = CAPTIONS.lineChars): string[] {
  if (text.length <= width) return [text];
  const words = text.split(' ');
  let best: { lines: [string, string]; cost: number } | null = null;
  for (let i = 1; i < words.length; i++) {
    const lines: [string, string] = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
    if (lines.some((l) => l.length > width)) continue;
    const cost = breakCost(words, i, lines);
    if (!best || cost < best.cost) best = { lines, cost };
  }
  if (best) return best.lines;
  const lines: string[] = [];
  for (const w of words) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${w}`.length <= width) lines[lines.length - 1] = `${last} ${w}`;
    else lines.push(w);
  }
  return lines;
}

/** What breaks the script's limits in one beat's lines (docs/video.md): the words, the marks the voice can't say, the caption's lines. */
export function lineProblems(beatId: string, lines: readonly Line[]): string[] {
  const problems: string[] = [];
  if (lines.length > WORDS.sentencesPerBeat)
    problems.push(`${beatId}: ${lines.length} sentences, at most ${WORDS.sentencesPerBeat} a beat`);
  const said = lines.map(sayOf);
  const total = said.reduce((n, s) => n + wordCount(s), 0);
  if (total > WORDS.perBeat) problems.push(`${beatId}: ${total} words, at most ${WORDS.perBeat} a beat`);
  for (const [i, s] of said.entries()) {
    if (wordCount(s) > WORDS.perSentence)
      problems.push(`${beatId}: “${s}” has ${wordCount(s)} words, at most ${WORDS.perSentence}`);
    if (/[:;()]/.test(s)) problems.push(`${beatId}: “${s}” has a colon, semicolon or bracket: write two sentences`);
    const caption = wrapCaption(captionOf(lines[i] as Line));
    if (caption.length > CAPTIONS.lines || caption.some((l) => l.length > CAPTIONS.lineChars))
      problems.push(`${beatId}: “${captionOf(lines[i] as Line)}” needs more than ${CAPTIONS.lines} caption lines`);
  }
  return problems;
}
