/**
 * A video's one timeline: each beat's length from its sentences' clips and the pacing rules (pacing.ts), the beats laid
 * end to end, and the captions placed on the sentences, so voice, picture and captions share one source of timing.
 */
import { CAPTIONS, LIMITS, PACING } from './pacing';
import { captionOf, sayOf, wordCount, wrapCaption, type Line } from './words';

/**
 * A beat of the script (docs/video.md, "Structure"): the opening (the picture alone before the first word), a voiced
 * beat (one idea, its sentences), a chapter beat (no voice: the zoom out and the chapter's label), or a beat over the
 * end card (drawn, not recorded: its sentences; the last, `end`, then holds the card).
 */
export interface Beat {
  id: string;
  kind: 'opening' | 'voice' | 'chapter' | 'card' | 'end';
  lines: readonly Line[];
  /** A chapter beat's label (`2 · Break it down`). */
  chapter?: string;
  /** The least it lasts, whatever its sentences: a silent video's opening, long enough to read its hook. */
  minSec?: number;
}

/** A beat's sentences and their clips' lengths: what places its voice. */
export interface Voiced {
  lines: readonly Line[];
  clips: readonly number[];
}

/**
 * The pause after sentence `i`: PACING.gap, or longer when its caption needs more time to read than its clip takes
 * (its cue lasts until the next sentence's), so a caption is never cut short by the next (docs/video.md, "Captions").
 */
const gapAfter = (v: Voiced, i: number): number =>
  Math.max(PACING.gap, captionOf(v.lines[i] as Line).length / CAPTIONS.cps - (v.clips[i] as number));

/** Where sentence `i` of a beat starts, from the beat's start. */
export function sentenceAt(v: Voiced, i: number): number {
  return PACING.lead + v.clips.slice(0, i).reduce((t, c, j) => t + c + gapAfter(v, j), 0);
}

/** When a beat's voice ends, from its start (0 when it has none). */
const voiceEnd = (v: Voiced): number =>
  v.clips.length === 0 ? 0 : sentenceAt(v, v.clips.length - 1) + (v.clips.at(-1) as number);

/** A beat's planned length, from its kind and its sentences (pacing.ts), and at least its own `minSec`. */
export function plannedLength(kind: Beat['kind'], v: Voiced, minSec = 0): number {
  const byKind =
    kind === 'opening'
      ? PACING.opening - PACING.lead // the next beat's lead completes the opening
      : kind === 'chapter'
        ? PACING.chapter
        : voiceEnd(v) + (kind === 'end' ? PACING.endHold : PACING.breath);
  return Math.max(byKind, minSec);
}

/** A beat's length as recorded: its planned length, or its last change on screen and the hold after it, if later. */
export const recordedLength = (planned: number, actedSec: number): number => Math.max(planned, actedSec + PACING.hold);

/** A beat as recorded: its sentences' clip lengths and the length it took. */
export interface Recorded extends Beat {
  clips: readonly number[];
  lengthSec: number;
  /** When its picture stopped moving after it began (its zoom settled), when recorded. */
  stillSec?: number;
}

/** A beat on the timeline: where it starts and ends, and where each of its sentences starts. */
export interface Placed extends Recorded {
  start: number;
  end: number;
  sentences: readonly number[];
}

/**
 * The beats laid end to end from 0, each boundary rounded to a frame at `fps` (the running total rounded, so the
 * roundings never add up), each sentence at its place in its beat.
 */
export function layOut(beats: readonly Recorded[], fps: number): Placed[] {
  let recorded = 0;
  let t = 0;
  return beats.map((b) => {
    recorded += b.lengthSec;
    const end = Math.round(recorded * fps) / fps;
    const sentences = b.clips.map((_, i) => t + sentenceAt(b, i));
    const placed = { ...b, lengthSec: end - t, start: t, end, sentences };
    t = end;
    return placed;
  });
}

/** A caption: its text (its lines joined by a newline) over its span, in seconds. */
export interface Cue {
  start: number;
  end: number;
  text: string;
}

/**
 * One cue per sentence (docs/video.md, "Captions"): from just before its clip to just after it, or to the next cue,
 * held longer when the reading speed asks it and the next cue allows; the chapter beats have none. A cue still read
 * faster than the limit is a problem.
 */
export function cuesOf(placed: readonly Placed[]): { cues: Cue[]; problems: string[] } {
  const spans = placed.flatMap((p) =>
    p.lines.map((line, i) => ({ line, at: p.sentences[i] as number, clip: p.clips[i] as number })),
  );
  const problems: string[] = [];
  const cues = spans.map((s, i) => {
    const start = Math.max(0, s.at - CAPTIONS.before);
    const next = spans[i + 1] ? (spans[i + 1] as { at: number }).at - CAPTIONS.before : Infinity;
    const text = captionOf(s.line);
    const reading = text.length / CAPTIONS.cps;
    const end = Math.min(next, Math.max(s.at + s.clip + CAPTIONS.after, start + reading));
    if (end - start < reading - 1e-9)
      problems.push(`“${text}” is shown ${(end - start).toFixed(1)} s, ${reading.toFixed(1)} s to read`);
    return { start, end, text: wrapCaption(text).join('\n') };
  });
  return { cues, problems };
}

/** The spoken words a minute over the whole video, holds included (docs/video.md: at most LIMITS.wordsPerMinute). */
export function wordsPerMinute(beats: readonly Beat[], totalSec: number): number {
  const words = beats.flatMap((b) => b.lines).reduce((n, l) => n + wordCount(sayOf(l)), 0);
  return words / (totalSec / 60);
}

/** What breaks the whole video's limits: its words a minute, its length (docs/video.md, "Length"). */
export function lengthProblems(beats: readonly Beat[], totalSec: number): string[] {
  const wpm = wordsPerMinute(beats, totalSec);
  return [
    ...(wpm > LIMITS.wordsPerMinute
      ? [`${wpm.toFixed(0)} words a minute, at most ${LIMITS.wordsPerMinute}: add holds or cut words`]
      : []),
    ...(totalSec > LIMITS.toleratedSec
      ? [`${totalSec.toFixed(1)} s long, at most ${LIMITS.toleratedSec}: cut the next beat in the cut order`]
      : []),
  ];
}

/**
 * The script cut to fit (docs/video.md, "Length"): the cuts applied in their order, each only while `estimate` of what
 * is left is over the tolerated length; the beats, and how many cuts it took. Never faster pacing.
 */
export function fitToLimit<B>(
  beats: readonly B[],
  cuts: readonly ((beats: readonly B[]) => readonly B[])[],
  estimate: (beats: readonly B[]) => number,
  from = 0,
): { beats: readonly B[]; cuts: number } {
  let out = cuts.slice(0, from).reduce((b, cut) => cut(b), beats);
  let n = from;
  while (estimate(out) > LIMITS.toleratedSec && n < cuts.length)
    out = (cuts[n++] as (b: readonly B[]) => readonly B[])(out);
  return { beats: out, cuts: n };
}

/** A WebVTT timestamp, `hh:mm:ss.mmm`. */
export function vttTime(sec: number): string {
  const ms = Math.round(sec * 1000);
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(Math.floor(ms / 3_600_000))}:${pad(Math.floor(ms / 60_000) % 60)}:${pad(Math.floor(ms / 1000) % 60)}.${pad(ms % 1000, 3)}`;
}

/** A WebVTT file of the cues, numbered from 1. */
export function toVtt(cues: readonly Cue[]): string {
  const blocks = cues.map((c, i) => `${i + 1}\n${vttTime(c.start)} --> ${vttTime(c.end)}\n${c.text}`);
  return `WEBVTT\n\n${blocks.join('\n\n')}\n`;
}

/** How much longer than a letter a pause after a mark is spoken, in letters. */
const PAUSE_WEIGHT: Readonly<Record<string, number>> = { '.': 7, '?': 7, '!': 7, ':': 5, ',': 3 };

/**
 * Roughly when `word` is spoken in a sentence `clipSec` long, from the clip's start: its letters spread evenly over its
 * length, a pause after each mark weighing a few letters more. A word not in the sentence throws.
 */
export function spokenAt(said: string, word: string, clipSec: number): number {
  const at = said.indexOf(word);
  if (at === -1) throw new Error(`“${word}” isn't in “${said}”`);
  const weight = (text: string) => [...text].reduce((n, ch) => n + 1 + (PAUSE_WEIGHT[ch] ?? 0), 0);
  return (weight(said.slice(0, at)) / weight(said)) * clipSec;
}

/**
 * The waits between the keys of `text`, typed at about `cps` characters a second: a human's uneven rhythm (a little
 * longer after a space), the same every take, each wait kept within `min`–`max` milliseconds.
 */
export function keyDelays(text: string, cps: number, o: { min?: number; max?: number } = {}): number[] {
  const { min = 70, max = 300 } = o;
  const totalMs = (text.length / cps) * 1000;
  const shape = [...text].map((ch, i) => (ch === ' ' ? 1.6 : 1) * (0.8 + 0.4 * ((Math.sin(i * 12.9898) + 1) / 2)));
  const sum = shape.reduce((a, b) => a + b, 0);
  return shape.map((w) => Math.round(Math.min(max, Math.max(min, (w / sum) * totalMs))));
}

/** A point on the page, in CSS pixels. */
export interface Point {
  x: number;
  y: number;
}

/** The points a pointer passes through from `from` to `to` in `steps` steps, easing in and out, with a slight arc. */
export function glide(from: Point, to: Point, steps: number): Point[] {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const bow = Math.min(40, Math.hypot(dx, dy) * 0.08);
  return Array.from({ length: steps }, (_, i) => {
    const t = (i + 1) / steps;
    const e = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
    const arc = Math.sin(Math.PI * t) * bow;
    const len = Math.hypot(dx, dy) || 1;
    return { x: from.x + dx * e - (dy / len) * arc, y: from.y + dy * e + (dx / len) * arc };
  });
}

/**
 * How long a beat is recorded: its planned length, or its last change on screen and the hold after it, whichever is
 * longer; a chapter beat at least `PACING.chapterAfterStill` past its zoom out's settling (`stillSec`), so its label is
 * fully shown about 1.2 s (docs/video.md, "Chapters").
 */
export function beatLength(kind: Beat['kind'], plannedSec: number, lastChangeSec: number, stillSec: number): number {
  return Math.max(
    recordedLength(plannedSec, lastChangeSec),
    kind === 'chapter' ? stillSec + PACING.chapterAfterStill : 0,
  );
}

/** Whether a take `totalSec` long is recorded again with one more cut: over the tolerated length, and a cut left. */
export const takeAgain = (totalSec: number, cuts: number, cutsInAll: number): boolean =>
  totalSec > LIMITS.toleratedSec && cuts < cutsInAll;

/** Every version of a script the cut order makes, the whole script first, each cut applied to the one before. */
export function scriptVersions<B>(beats: readonly B[], cuts: readonly ((b: readonly B[]) => readonly B[])[]) {
  return cuts.reduce<(readonly B[])[]>((all, cut) => [...all, cut(all.at(-1) as readonly B[])], [beats]);
}

/** The beat the poster is taken from: the first of `prefer` the video kept (the cut order may take one out), else the first. */
export const posterBeat = <P extends { id: string }>(placed: readonly P[], prefer: readonly string[]): P =>
  (prefer.map((id) => placed.find((p) => p.id === id)).find((p) => p !== undefined) ?? placed[0]) as P;
