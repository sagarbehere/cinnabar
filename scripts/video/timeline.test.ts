import { describe, expect, it } from 'vitest';
import { LIMITS, PACING } from './pacing';
import {
  cuesOf,
  fitToLimit,
  glide,
  keyDelays,
  layOut,
  lengthProblems,
  plannedLength,
  recordedLength,
  sentenceAt,
  spokenAt,
  toVtt,
  vttTime,
  wordsPerMinute,
  type Beat,
  type Recorded,
  beatLength,
  posterBeat,
  scriptVersions,
  takeAgain,
} from './timeline';

const voiced = (id: string, clips: number[], lengthSec: number, lines?: string[]): Recorded => ({
  id,
  kind: 'voice',
  lines: lines ?? clips.map((_, i) => `Line ${id}${i}.`),
  clips,
  lengthSec,
});

describe('the video’s timeline', () => {
  const v = (clips: number[], lines = clips.map(() => 'Hi.')) => ({ lines, clips });

  it('places a beat’s sentences after its lead, a gap between them', () => {
    expect(sentenceAt(v([2, 3]), 0)).toBe(PACING.lead);
    expect(sentenceAt(v([2, 3]), 1)).toBeCloseTo(PACING.lead + 2 + PACING.gap);
  });

  it('waits after a sentence until its caption can be read, when its clip is shorter than the reading', () => {
    const caption = 'You can do everything from the keyboard.'; // 40 characters: 2.35 s to read at 17 a second
    expect(sentenceAt(v([1.9, 1], [caption, 'Next.']), 1)).toBeCloseTo(PACING.lead + caption.length / 17);
  });

  it('plans each kind of beat by the pacing rules: the opening, a voiced beat, a chapter, the end card', () => {
    expect(plannedLength('opening', v([])) + PACING.lead).toBeCloseTo(PACING.opening); // the first word at the opening’s length
    expect(plannedLength('voice', v([2, 3]))).toBeCloseTo(PACING.lead + 2 + PACING.gap + 3 + PACING.breath);
    expect(plannedLength('chapter', v([]))).toBe(PACING.chapter);
    expect(plannedLength('card', v([2]))).toBeCloseTo(PACING.lead + 2 + PACING.breath);
    expect(plannedLength('end', v([2]))).toBeCloseTo(PACING.lead + 2 + PACING.endHold);
  });

  it('holds a beat’s last change on screen before the next beat, when the act runs past the voice', () => {
    expect(recordedLength(5, 3)).toBe(5);
    expect(recordedLength(5, 4.5)).toBeCloseTo(4.5 + PACING.hold);
  });

  it('lays the beats end to end, every boundary on a frame, the running total rounded so it never drifts', () => {
    const placed = layOut([voiced('a', [1], 3.01), voiced('b', [1, 1], 2.98)], 30);
    expect(placed.map((p) => [p.start, p.end])).toEqual([
      [0, 3],
      [3, 6],
    ]);
    expect(placed[1]?.sentences).toEqual([3 + PACING.lead, 3 + PACING.lead + 1 + PACING.gap]);
    const many = layOut(
      Array.from({ length: 20 }, (_, i) => voiced(String(i), [1], 1.016)),
      30,
    );
    expect(Math.abs((many.at(-1)?.end ?? 0) - 20 * 1.016)).toBeLessThanOrEqual(1 / 60 + 1e-9);
  });

  it('captions one sentence a cue, from just before its clip to just after it, cut at the next cue', () => {
    const placed = layOut([voiced('a', [1.5, 1.5], 5, ['Short one.', 'Another.'])], 30);
    const { cues, problems } = cuesOf(placed);
    const first = PACING.lead;
    const second = PACING.lead + 1.5 + PACING.gap;
    expect(cues).toEqual([
      { start: first - 0.1, end: second - 0.1, text: 'Short one.' },
      { start: second - 0.1, end: second + 1.5 + 0.4, text: 'Another.' },
    ]);
    expect(problems).toEqual([]);
  });

  it('holds a cue longer to keep its reading speed, the next sentence waiting for it', () => {
    const long = 'Every action has a shortcut, and here are all of them.'; // 54 characters: 3.2 s to read
    const alone = cuesOf(layOut([voiced('a', [1], 6, [long])], 30));
    expect((alone.cues[0]?.end ?? 0) - (alone.cues[0]?.start ?? 0)).toBeCloseTo(long.length / 17);
    const crowded = cuesOf(layOut([voiced('a', [1, 1], 6, [long, 'Next.'])], 30));
    expect(crowded.problems).toEqual([]); // the next sentence waits for it (sentenceAt)
  });

  it('breaks a long caption into two lines in the cue', () => {
    const { cues } = cuesOf(
      layOut([voiced('a', [3], 6, ['A to-do app powerful enough for every project and more.'])], 30),
    );
    expect(cues[0]?.text).toBe('A to-do app powerful enough\nfor every project and more.');
  });

  it('counts the spoken words a minute, and fails a video that talks too much or runs past its tolerated length', () => {
    const beats: Beat[] = [{ id: 'a', kind: 'voice', lines: ['One two three four.', 'Press ⌘K.'] }];
    expect(wordsPerMinute(beats, 3)).toBeCloseTo(7 * 20); // ⌘K is said as two words
    expect(lengthProblems(beats, 3)).toEqual([expect.stringContaining('140 words a minute')]);
    expect(lengthProblems(beats, 60)).toEqual([]);
    expect(lengthProblems(beats, LIMITS.toleratedSec + 1)).toEqual([expect.stringContaining('cut the next beat')]);
  });

  it('cuts in order only while the estimate is over the tolerated length, never otherwise', () => {
    const cuts = [(b: readonly number[]) => b.slice(1), (b: readonly number[]) => b.slice(1)];
    const sum = (b: readonly number[]) => b.reduce((a, x) => a + x, 0);
    expect(fitToLimit([100, 30], cuts, sum)).toEqual({ beats: [100, 30], cuts: 0 }); // 130: within the tolerance, no padding, no cut
    expect(fitToLimit([20, 100, 30], cuts, sum)).toEqual({ beats: [100, 30], cuts: 1 }); // 150: over
    expect(fitToLimit([10, 100, 30], cuts, () => 0, 2)).toEqual({ beats: [30], cuts: 2 }); // a re-record’s cuts
    expect(fitToLimit([200, 300], cuts, sum).cuts).toBe(2); // out of cuts: it stops, and lengthProblems says so
  });

  it('writes WebVTT: the header, numbered cues, hh:mm:ss.mmm', () => {
    expect(vttTime(3723.4567)).toBe('01:02:03.457');
    expect(
      toVtt([
        { start: 0, end: 6.6583, text: 'Hello.' },
        { start: 6.6583, end: 11, text: 'Again.' },
      ]),
    ).toBe('WEBVTT\n\n1\n00:00:00.000 --> 00:00:06.658\nHello.\n\n2\n00:00:06.658 --> 00:00:11.000\nAgain.\n');
  });

  it('places a word in its sentence by its letters, a mark’s pause weighing more; a missing word throws', () => {
    const line = 'Done? Tick it off.';
    expect(spokenAt(line, 'Done', 2)).toBe(0);
    const tick = spokenAt(line, 'Tick', 2);
    expect(tick).toBeGreaterThan(spokenAt('Done Tick it off.', 'Tick', 2)); // the question mark's pause
    expect(tick).toBeLessThan(2);
    expect(() => spokenAt(line, 'Undo', 2)).toThrow('“Undo” isn');
  });

  it('types at an uneven human pace at about the speed given, the same every take', () => {
    const text = 'Call the plumber tomorrow 5pm #calls';
    const delays = keyDelays(text, PACING.typeCps);
    expect(delays).toHaveLength(text.length);
    expect(delays).toEqual(keyDelays(text, PACING.typeCps));
    expect(new Set(delays).size).toBeGreaterThan(3);
    expect(Math.abs(delays.reduce((a, b) => a + b, 0) - (text.length / PACING.typeCps) * 1000)).toBeLessThan(150);
    expect(Math.max(...keyDelays('ab', 0.1))).toBe(300); // never slower than a person types
    expect(Math.min(...keyDelays('abcdefghij', 1000))).toBe(70); // nor faster
  });

  it('glides the pointer from where it is to its target, arriving exactly', () => {
    const path = glide({ x: 0, y: 0 }, { x: 300, y: 100 }, 20);
    expect(path).toHaveLength(20);
    expect(path.at(-1)).toEqual({ x: 300, y: 100 });
    expect(path[0]?.x).toBeLessThan(10); // eases in
  });
});

describe('the recording’s rules', () => {
  it('records a beat its planned length, or to its last change and the hold after; a chapter at least 1.6 s past its zoom out', () => {
    expect(beatLength('voice', 4, 2, 0)).toBe(4);
    expect(beatLength('voice', 4, 3.5, 0)).toBeCloseTo(3.5 + 1.2);
    expect(beatLength('chapter', 1.6, 0.6, 0.6)).toBeCloseTo(0.6 + 1.6); // its label fully shown about 1.2 s
    expect(beatLength('chapter', 1.6, 0, 0)).toBe(1.6); // nothing zoomed out: as planned
  });

  it('records again only over the tolerated length, and only while a cut is left', () => {
    expect([takeAgain(144, 0, 3), takeAgain(142, 0, 3), takeAgain(150, 3, 3)]).toEqual([true, false, false]);
  });

  it('lists every version the cut order makes, the whole script first', () => {
    const drop = (n: number) => (b: readonly number[]) => b.filter((x) => x !== n);
    expect(scriptVersions([1, 2, 3], [drop(2), drop(3)])).toEqual([[1, 2, 3], [1, 3], [1]]);
  });

  it('takes the poster from the first preferred beat the video kept', () => {
    const placed = [{ id: 'meet' }, { id: 'parts' }, { id: 'enter' }];
    expect([posterBeat(placed, ['preview', 'parts']).id, posterBeat(placed, ['gone']).id]).toEqual(['parts', 'meet']);
  });
});
