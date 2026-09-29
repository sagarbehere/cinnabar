import { describe, expect, it } from 'vitest';
import { FILTER_EXAMPLES, filterExamples } from './filter-help';
import { loadSchema } from './query';
import { readQuickFilter } from './quick-filter';
import { addMockProperties, createTestCore } from './testing';

describe('filter syntax sheet', () => {
  it('[UI-60] every example reads in the quick filter as its sheet says (with the usual properties)', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    const s = await loadSchema(t.ctx);
    for (const e of FILTER_EXAMPLES) {
      const r = readQuickFilter(e.insert ?? e.text, s.filter);
      if (e.insert) expect(r.kind, e.text).toBe('incomplete'); // a pattern to finish
      else if (e.words) expect(r.kind, e.text).toBe('title');
      else expect(r.kind, e.text).toBe('filter');
    }
    expect(filterExamples(s.filter)).toHaveLength(FILTER_EXAMPLES.length);
  });

  it('[UI-60] examples that need a property you don’t have are left out', async () => {
    const t = createTestCore();
    const s = await loadSchema(t.ctx); // no custom properties
    const shown = filterExamples(s.filter).map((e) => e.text);
    expect(shown).toContain('#calls');
    expect(shown).toContain('under:"…"');
    expect(shown).toContain('invoice');
    expect(shown).not.toContain('priority = P1');
    expect(shown).not.toContain('energy = high');
  });
});
