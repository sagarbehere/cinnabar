import { seedFixture } from '@cinnabar/core/seed';
import { createTestCore, optionId } from '@cinnabar/core/testing';
import { FIXTURE_TODAY } from '@cinnabar/filter/testing';
import { describe, expect, it } from 'vitest';
import { toastWordsFor } from './toast-words';

describe('a toast’s words', () => {
  it('[DROP-09] [PROP-20] a property’s value as the codec writes it: a label, a duration, yes/no; a built-in yes/no too', async () => {
    const t = createTestCore();
    await seedFixture(t.storage); // Priority, Estimate (a duration), Urgent (a yes/no), …
    const schema = await t.schema();
    const words = toastWordsFor(FIXTURE_TODAY, schema);
    expect([words.valueText('priority', optionId(schema, 'priority', 'P1')), words.valueText('estimate', 90), words.valueText('urgent', true)])
      .toEqual(['P1', '1h 30m', 'yes']);
    expect([words.valueText('someday', true), words.valueText('inbox', false)]).toEqual(['yes', 'no']); // a built-in too (views.md: someday → yes)
    expect(words.valueText('gone', 1)).toBeUndefined();
    expect(toastWordsFor(FIXTURE_TODAY, null).valueText('someday', false)).toBe('no'); // before the first load
  });
});
