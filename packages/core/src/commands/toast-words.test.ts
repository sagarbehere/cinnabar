import { seedFixture } from '../seed/index';
import { createTestCore, optionId } from '../testing';
import { describe, expect, it } from 'vitest';
import { dropChangesText } from './change-words';
import { toastWordsFor } from './toast-words';

describe('a toast’s words', () => {
  it('[DROP-09] [PROP-20] a property’s value as the codec writes it: a label, a duration, yes/no; a built-in yes/no too', async () => {
    const t = createTestCore();
    await seedFixture(t.storage); // Priority, Estimate (a duration), Urgent (a yes/no), …
    const schema = await t.schema();
    const words = toastWordsFor(t.ctx.clock, schema);
    expect([
      words.valueText('priority', optionId(schema, 'priority', 'P1')),
      words.valueText('estimate', 90),
      words.valueText('urgent', true),
    ]).toEqual(['P1', '1h 30m', 'yes']);
    expect([words.valueText('someday', true), words.valueText('inbox', false)]).toEqual(['yes', 'no']); // a built-in too (views.md: someday → yes)
    expect(words.valueText('gone', 1)).toBeUndefined();
    expect(toastWordsFor(t.ctx.clock, null).valueText('someday', false)).toBe('no'); // before the first load
  });

  it('[UI-72] a long text set is named in about a line, its line breaks as spaces', async () => {
    const t = createTestCore();
    await seedFixture(t.storage);
    const words = toastWordsFor(t.ctx.clock, await t.schema());
    const value = 'Compare the two years,\nlist only what changes. '.repeat(40);
    expect(dropChangesText([{ field: 'waiting_on', action: 'set', value }], words)).toBe(
      'Waiting on → Compare the two years, list…',
    );
    expect(dropChangesText([{ field: 'tags', action: 'add', value: 'a'.repeat(200) }], words)).toBe(
      `+#${'a'.repeat(30)}…`,
    );
  });
});
