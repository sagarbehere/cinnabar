/**
 * The on-screen labels' spans on the timeline (docs/video.md, "Structure"): the opening title, each chapter's label over
 * its chapter beat, and the claims' chips, each appearing as its word is spoken. Captions are timeline.ts's.
 */
import { PACING } from './pacing';
import { spokenAt, type Placed } from './timeline';
import { sayOf, type Line } from './words';

/** A label to draw: the title, a chapter's, chip `index`, or a key's badge; over its span. */
export type Label =
  | { kind: 'title'; start: number; end: number }
  | { kind: 'veil'; start: number; end: number }
  | { kind: 'chapter'; text: string; start: number; end: number }
  | { kind: 'chip'; index: number; start: number; end: number }
  | { kind: 'badge'; text: string; start: number; end: number };

/** How long a label outlasts its beat: it fades as the next beat's first motion starts. */
const TAIL = 0.3;
/** A chapter's label fades in this long after its veil, so it never shows over unveiled text (the v4 review). */
const VEIL_LEAD = 0.3;

/** When `word` of beat `id` is spoken; a beat or word not there throws. */
function wordTime(placed: readonly Placed[], id: string, word: string): number {
  const beat = placed.find((p) => p.id === id);
  if (!beat) throw new Error(`no beat ${id} for a label`);
  const i = beat.lines.findIndex((l) => sayOf(l).includes(word));
  if (i === -1) throw new Error(`“${word}” isn't in beat ${id}`);
  return (beat.sentences[i] as number) + spokenAt(sayOf(beat.lines[i] as Line), word, beat.clips[i] as number);
}

/**
 * The labels: the title from the start until the first sentence is under way; each chapter's veil over its beat, from
 * when its zoom out has settled (as recorded), so it never fades in over zoomed text, and its label once the veil is up;
 * each chip (all in one beat) from its word until its beat ends, so they gather one by one and leave together.
 */
export function labelsOf(placed: readonly Placed[], chips: readonly { beat: string; word: string }[]): Label[] {
  const first = placed.find((p) => p.sentences.length > 0);
  const title: Label[] = first
    ? [{ kind: 'title', start: 0.2, end: (first.sentences[0] as number) + PACING.lead + TAIL }]
    : [];
  const chapters: Label[] = placed
    .filter((p) => p.kind === 'chapter' && p.chapter !== undefined)
    .flatMap((p): Label[] => {
      // once its zoom out has settled, as recorded (at once when nothing zoomed out)
      const start = p.start + Math.min(p.stillSec ?? PACING.zoomSec, PACING.zoomSec) + 0.1;
      // on through the next beat's lead, until its first word, so the label is read (the v5 review: 0.6 s fully up)
      const next = placed[placed.indexOf(p) + 1];
      const end = next?.sentences[0] ?? p.end + TAIL;
      return [
        { kind: 'veil', start, end },
        { kind: 'chapter', text: p.chapter as string, start: start + VEIL_LEAD, end },
      ];
    });
  const times = chips.map((c) => wordTime(placed, c.beat, c.word));
  const beatEnd = chips[0] ? (placed.find((p) => p.id === chips[0]?.beat) as Placed).end : 0;
  const chipLabels: Label[] = times.map((t, i) => ({ kind: 'chip', index: i, start: t, end: beatEnd + TAIL }));
  return [...title, ...chapters, ...chipLabels];
}

/**
 * Each key press's badge (docs/video.md, "Pacing"): from the press for PACING.badgeSec, or until the next press, so two
 * never show at once; none for a press before `from` (a quickstart's keyboard chapter: the chapters before it are
 * shown by mouse, and the keys typed there, Enter after a title, get no badge). `presses` are on the timeline (seconds
 * from the video's start).
 */
export function badgesOf(presses: readonly { label: string; at: number }[], from = 0): Label[] {
  const sorted = presses.filter((p) => p.at >= from).sort((a, b) => a.at - b.at);
  return sorted.map((p, i) => ({
    kind: 'badge',
    text: p.label,
    start: p.at,
    end: Math.min(p.at + PACING.badgeSec, sorted[i + 1]?.at ?? Infinity),
  }));
}
