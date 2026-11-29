import { describe, expect, it } from 'vitest';
import { captionOf, lineProblems, sayOf, spokenText, wordCount, wrapCaption } from './words';

describe('a video’s words', () => {
  it('says written text as a person would: keys, a site, a hyphenated word', () => {
    expect(spokenText('Press ⌘K to find them all.')).toBe('Press Command K to find them all.');
    expect(spokenText('Select it and press ⇧N.')).toBe('Select it and press Shift N.');
    expect(spokenText('Try it now at cinnabar.app.')).toBe('Try it now at cinnabar dot app.');
    expect(spokenText('A free to-do app. No sign-up, end-to-end.')).toBe('A free too do app. No sign up, end to end.');
    expect(spokenText('To-do lists.')).toBe('Too do lists.'); // "to-do" said as "too do": Ava drops the T otherwise
    expect(spokenText('Mac & Web')).toBe('Mac and Web');
    expect(spokenText('Press ⌘K, or Ctrl K on Windows.')).toBe('Press Command K, or Control K on Windows.');
  });

  it('takes a line’s own wording for the voice when it only adds a pause, and refuses one that says other words', () => {
    const line = { text: 'Press ⌘K to find them all.', say: 'Press ⌘K, to find them all.' };
    expect(captionOf(line)).toBe('Press ⌘K to find them all.');
    expect(sayOf(line)).toBe('Press Command K, to find them all.');
    expect(() => sayOf({ text: 'Type the step, press Enter.', say: 'Type the step, and press Enter.' })).toThrow(
      'says other words',
    );
  });

  it('counts the words said', () => {
    expect(wordCount(sayOf('Press ⌘K.'))).toBe(3);
    expect(wordCount('It’s for tomorrow, so it waits in Upcoming.')).toBe(8);
  });

  it('breaks a caption into one line, else two within the width, at a phrase’s edge', () => {
    expect(wrapCaption('Press N.')).toEqual(['Press N.']);
    expect(wrapCaption('aaaa bbbb cccc dddd eeee', 9)).toEqual(['aaaa bbbb', 'cccc dddd', 'eeee']);
  });

  it('breaks after punctuation, and never ends a line on a function word (the v2 review’s four cues)', () => {
    expect(wrapCaption('Cinnabar picks out the date, the time and the tag.')).toEqual([
      'Cinnabar picks out the date,',
      'the time and the tag.',
    ]);
    expect(wrapCaption('It’s for tomorrow, so it waits in Upcoming.')).toEqual([
      'It’s for tomorrow,',
      'so it waits in Upcoming.',
    ]);
    expect(wrapCaption('It stays a moment, and Undo is right there.')).toEqual([
      'It stays a moment,',
      'and Undo is right there.',
    ]);
    expect(wrapCaption('Cinnabar is free, on the Mac and in your browser.')).toEqual([
      'Cinnabar is free,',
      'on the Mac and in your browser.',
    ]);
  });

  it('without punctuation, breaks before a phrase rather than after its first word', () => {
    const [first] = wrapCaption('The line below shows exactly what you’ll get today.');
    expect(first?.split(' ').at(-1)).not.toMatch(/^(the|a|and|to|of|in|on)$/i);
    for (const text of [
      'A free to-do app that keeps your tasks on your device.',
      'Undo is right there, if you change your mind.',
    ])
      expect(wrapCaption(text)[0]?.split(' ').at(-1)?.toLowerCase()).not.toMatch(
        /^(the|a|an|and|or|so|to|of|in|on|at|that|your)$/,
      );
  });

  it('breaks before a relative clause rather than after its verb (the v3 review’s cue 2)', () => {
    expect(wrapCaption('A free to-do app that keeps your tasks on your device.')).toEqual([
      'A free to-do app',
      'that keeps your tasks on your device.',
    ]);
  });

  it('names what breaks the script’s limits: sentences and words a beat, words a sentence, marks, caption lines', () => {
    expect(lineProblems('ok', ['Press N.', 'Then type it the way you’d say it.'])).toEqual([]);
    expect(lineProblems('three', ['One.', 'Two.', 'Three.'])).toEqual(['three: 3 sentences, at most 2 a beat']);
    expect(lineProblems('long', ['One two three four five six seven eight nine ten eleven twelve thirteen.'])).toEqual([
      expect.stringContaining('13 words, at most 12'),
    ]);
    expect(
      lineProblems('wordy', [
        'One two three four five six seven eight nine ten eleven.',
        'One two three four five six seven eight nine ten.',
      ]),
    ).toEqual(['wordy: 21 words, at most 20 a beat']);
    expect(lineProblems('colon', ['Three dates: do, due and deadline.'])).toEqual([expect.stringContaining('colon')]);
    expect(lineProblems('wide', [`${'abcdefghij '.repeat(9)}x.`])).toEqual([expect.stringContaining('caption lines')]);
  });
});
