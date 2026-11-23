import { describe, expect, it } from 'vitest';
import { asPropKey } from './fields';
import { nearestField } from './hints';
import { parseFilter } from './parse';
import { schema } from './testing';

const message = (text: string): string => {
  const r = parseFilter(text, schema);
  return r.ok ? 'parsed' : r.error.message;
};

describe('[FILT-30] what to write instead of another app’s words', () => {
  it('[FILT-30] Todoist’s and other apps’ forms say what this language writes', () => {
    expect(
      [
        'p1',
        'today | overdue',
        'open & overdue',
        'no date',
        '@home & open',
        'not done',
        '#work and #home',
        'priority in (P1, P2)',
        'today',
        'Tomorrow & open',
      ].map(message),
    ).toEqual([
      "p1 is Todoist's: compare your priority property, such as priority = P1.",
      "For today's tasks, write do <= today (or due, deadline).", // the first error is today's
      'For overdue tasks, write open & (due < today | deadline < today).',
      'For tasks with no date, write no do & no due & no deadline.',
      'Tags are written with #: #home.',
      'Write !done for not done.',
      'Write & for and, | for or.',
      'A list goes in square brackets: priority in [P1, P2].',
      "For today's tasks, write do <= today (or due, deadline).",
      "For tomorrow's tasks, write do <= tomorrow (or due, deadline).",
    ]);
  });

  it('[FILT-30] a hint is said only where the error is: the unknown name itself, or the text at the parser’s error (review F1 of 4b141ee)', () => {
    expect(message('title = "p1 and @home" & bogus')).toBe('Unknown field "bogus".');
    expect(message('title contains "not done" | title = "overdue"')).toBe('parsed');
    expect(message('deu < today')).toBe('Unknown field "deu". Did you mean due?');
    expect(message('open & due < today & tittle = x')).toBe('Unknown field "tittle". Did you mean title?');
    expect(message('do <= today &')).toMatch(/^Expected/); // the parser's own: the value today is right
    expect(message('open # p1 and @home\n& bogus')).toBe('Unknown field "bogus".'); // a comment's words
    expect(message('#work and')).toBe('Write & for and, | for or.');
    expect([message('date < today'), message('has date')]).toEqual([
      'Unknown field "date". Did you mean due?',
      'Unknown field "date". Did you mean due?',
    ]); // review F1 of c08b595: only `no date`
    const r = parseFilter('open & @home', schema);
    expect(!r.ok && r.error).toMatchObject({ offset: 7, column: 8 });
  });

  it('[FILT-30] an unknown field names the one field a typo or two away; none when two are as near, or none is', () => {
    expect(message('priorty >= P2')).toBe('Unknown field "priorty". Did you mean priority?');
    expect(message('estimat < 60m')).toBe('Unknown field "estimat". Did you mean estimate?');
    expect(message('no deu')).toBe('Unknown field "deu". Did you mean due?');
    expect(nearestField('zzzzzz', schema)).toBeNull();
    expect(nearestField('d', schema)).toBe('do');
    const twins = {
      ...schema,
      properties: [
        ...schema.properties,
        { ...schema.properties[0]!, key: asPropKey('mood') },
        { ...schema.properties[0]!, key: asPropKey('mode') },
      ],
    };
    expect(nearestField('modd', twins)).toBeNull(); // mood and mode as near
  });
});
