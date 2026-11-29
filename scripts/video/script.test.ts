import { describe, expect, it } from 'vitest';
import { badgesOf, labelsOf } from './labels';
import { BADGES_FROM, BEATS, CHIPS, CUTS, END_CARD, POSTER_BEATS } from './scenes';
import { layOut, scriptVersions, type Recorded } from './timeline';
import { lineProblems, sayOf } from './words';

const versions = scriptVersions(BEATS, CUTS); // the render's own list (quickstart.ts)
const ids = (beats: typeof BEATS) => beats.map((b) => b.id);

describe('the quickstart’s script', () => {
  it('keeps docs/video.md’s limits on words and captions, in every version the cuts make', () => {
    for (const beats of versions) expect(beats.flatMap((b) => lineProblems(b.id, b.lines))).toEqual([]);
  });

  it('opens on the picture, gives every chapter a beat of its own, and ends on the end card', () => {
    expect(BEATS[0]?.kind).toBe('opening');
    expect(BEATS.at(-1)?.kind).toBe('end');
    expect(BEATS.filter((b) => b.kind === 'chapter').map((b) => b.chapter)).toEqual([
      '1 · Add a task',
      '2 · Break it down',
      '3 · Plan',
      '4 · Finish',
      '5 · Everything from the keyboard',
    ]);
    expect(BEATS.find((b) => b.kind === 'end')?.lines.map(sayOf)).toEqual(['Try it now at cinnabar dot app.']);
  });

  it('cuts in its order, never the hook, a chapter beat or the end card', () => {
    const removed = versions
      .slice(1)
      .map((v, i) => ids(versions[i] as typeof BEATS).filter((id) => !ids(v).includes(id)));
    expect(removed).toEqual([['preview'], ['project'], ['jump', 'go']]);
    const kept = ids(versions.at(-1) as typeof BEATS);
    for (const b of BEATS.filter(
      (x) => ['opening', 'chapter', 'card', 'end'].includes(x.kind) || ['meet', 'values'].includes(x.id),
    ))
      expect(kept).toContain(b.id);
  });

  it('shows the keys from the keyboard’s chapter on, and names no platform on the end card', () => {
    expect(BEATS.find((b) => b.id === BADGES_FROM)?.chapter).toBe('5 · Everything from the keyboard');
    const card = [
      END_CARD.line,
      END_CARD.action,
      ...BEATS.filter((b) => b.kind === 'card').flatMap((b) => b.lines.map(sayOf)),
    ];
    expect(card.join(' ')).not.toMatch(/\b(Mac|iPhone|iPad|Windows|Linux|Android|browser|web)\b/i);
  });

  it('writes no doubled denial (“No X. No Y.”), which reads as stock copy', () => {
    for (const b of BEATS) expect(b.lines.map(sayOf).join(' ')).not.toMatch(/\bNo \w+[.,]\s+No \w+/);
  });

  it('labels the opening, each chapter beat, and each claim as its word is said', () => {
    const recorded: Recorded[] = BEATS.map((b) => ({ ...b, clips: b.lines.map(() => 1), lengthSec: 4 }));
    const placed = layOut(recorded, 30);
    const labels = labelsOf(placed, CHIPS);
    const chapters = labels.filter((l) => l.kind === 'chapter');
    const veils = labels.filter((l) => l.kind === 'veil');
    expect([chapters.length, veils.length]).toEqual([5, 5]);
    for (const [i, c] of chapters.entries()) expect(c.start).toBeGreaterThan(veils[i]?.start ?? Infinity); // the veil first
    const claims = placed.find((p) => p.id === 'values');
    const chips = labels.filter((l) => l.kind === 'chip');
    expect(chips.map((c) => c.start)).toEqual([...chips.map((c) => c.start)].sort((a, b) => a - b));
    expect(chips[0]?.start).toBeGreaterThanOrEqual(claims?.start ?? Infinity);
    expect(labels[0]).toMatchObject({ kind: 'title', start: 0.2 });
  });
});

describe('the poster', () => {
  it('has one of its beats in every version the cut order makes', () => {
    for (const beats of versions)
      expect(beats.some((b) => (POSTER_BEATS as readonly string[]).includes(b.id))).toBe(true);
  });
});

describe('the key badges', () => {
  it('shows none for a press before the beat they start from', () => {
    expect(
      badgesOf(
        [
          { label: '⏎ Enter', at: 3 },
          { label: '⌘K', at: 10 },
        ],
        8,
      ),
    ).toEqual([{ kind: 'badge', text: '⌘K', start: 10, end: 10 + 1.2 }]);
  });

  it('shows each press’s badge for its time, cut short by the next press so two never show at once', () => {
    expect(
      badgesOf([
        { label: '⌘K', at: 10 },
        { label: 'N', at: 2 },
        { label: '⏎ Enter', at: 10.5 },
      ]),
    ).toEqual([
      { kind: 'badge', text: 'N', start: 2, end: 2 + 1.2 },
      { kind: 'badge', text: '⌘K', start: 10, end: 10.5 },
      { kind: 'badge', text: '⏎ Enter', start: 10.5, end: 10.5 + 1.2 },
    ]);
  });
});
