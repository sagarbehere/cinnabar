import { describe, expect, it } from 'vitest';
import { quotedTitle, shortText, TITLE_IN_TEXT } from './title-text';

describe('a title named in text (B-109)', () => {
  it('[CMD-30] a short title is quoted whole, up to TITLE_IN_TEXT characters', () => {
    expect(quotedTitle('Buy milk')).toBe('“Buy milk”');
    const full = 'a'.repeat(TITLE_IN_TEXT);
    expect(quotedTitle(full)).toBe(`“${full}”`);
  });

  it('[CMD-30] a longer one is cut at the last word that fits, with “…”', () => {
    expect(quotedTitle('Plan the quarterly offsite with the whole team in Lisbon')).toBe(
      '“Plan the quarterly offsite…”',
    );
    expect(quotedTitle('Plan the quarterly offsite with whole team')).toBe('“Plan the quarterly offsite…”'); // "with" would end at 31
    expect(quotedTitle('Plan the quarterly offsite wi team')).toBe('“Plan the quarterly offsite wi…”'); // a word ending at 30 fits
  });

  it('[CMD-30] one long word, or a last space too early, is cut at TITLE_IN_TEXT characters; an emoji is never halved', () => {
    expect(quotedTitle('x'.repeat(50))).toBe(`“${'x'.repeat(TITLE_IN_TEXT)}…”`);
    expect(quotedTitle(`Re ${'y'.repeat(40)}`)).toBe(`“Re ${'y'.repeat(TITLE_IN_TEXT - 3)}…”`);
    expect(quotedTitle('🎉'.repeat(40))).toBe(`“${'🎉'.repeat(TITLE_IN_TEXT)}…”`);
    expect(quotedTitle(`${'🎉'.repeat(16)} ${'y'.repeat(30)}`)).toBe(`“${'🎉'.repeat(16)}…”`); // the space counted in characters, not code units (review F3 of bab4cd5)
  });

  it('[UI-72] a value is cut the same way, unquoted, its line breaks as spaces', () => {
    expect(shortText('Accountant')).toBe('Accountant');
    expect(shortText('One\nTwo')).toBe('One Two');
    expect(shortText('Compare the 2026 and 2027 rules.\n\nName your sources.')).toBe('Compare the 2026 and 2027…');
  });
});
