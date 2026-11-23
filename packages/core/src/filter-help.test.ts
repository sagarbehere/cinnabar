import { BUILTIN_FIELDS, parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { FILTER_HELP, FILTER_HELP_NOTES } from './filter-help';
import { loadSchema } from './query';
import { readQuickFilter } from './quick-filter';
import { addMockProperties, createTestCore } from './testing';

/** The codes in a line of Help's text: what it writes in backticks. */
const codesIn = (text: string): string[] => [...text.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

describe('Help → Filter syntax', () => {
  it('[UI-60] every code on the page works as the page says (with the usual properties)', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    await t.task({ title: 'Todo app' }); // under:"Todo app" needs the task
    await t.task({ title: 'Home office' });
    await t.task({ title: 'Home' }); // the notes' under:"Home"
    const s = await loadSchema(t.ctx);
    for (const section of FILTER_HELP) {
      for (const row of section.rows) {
        for (const code of row.codes) {
          if (row.check === 'words') expect(readQuickFilter(code, s.filter).kind, code).toBe('title');
          else {
            const text = row.check ? row.check.replace('{}', code) : code;
            const r = parseFilter(text, s.filter);
            expect(r.ok ? 'ok' : r.error.message, text).toBe('ok');
          }
        }
      }
    }
    // R-528: every code in the pitfalls, read from the page: a filter that works, or one named here as no filter on its own
    const keys = ['priority', 'estimate', 'waiting_on']; // property keys, named as such
    expect(keys.filter((k) => !s.filter.properties.some((p) => p.key === k))).toEqual([]);
    const notFilters = new Set([...keys, '<=', '≤', '>=', '≥', 'sql:"…"']);
    const noteCodes = FILTER_HELP_NOTES.flatMap((note) => codesIn(note)).filter((code) => !notFilters.has(code));
    expect(noteCodes).toContain('under:"Home"');
    for (const text of noteCodes) {
      const r = parseFilter(text, s.filter);
      expect(r.ok ? 'ok' : r.error.message, text).toBe('ok');
    }
    expect(FILTER_HELP_NOTES.length).toBeGreaterThan(0);
    // And `P1` alone really isn't a filter, as the page says.
    expect(readQuickFilter('P1', s.filter).kind).toBe('title');
  });

  it('[UI-60] R-528: the Dates intro names every date field there is, read from the page, and each compares with today', async () => {
    const t = createTestCore();
    const s = await loadSchema(t.ctx);
    const intro = FILTER_HELP.find((section) => section.heading === 'Dates')?.intro ?? '';
    const fields = codesIn(intro.slice(0, intro.indexOf('Compare')));
    const dated = BUILTIN_FIELDS.filter((f) => f.type === 'date' || f.type === 'timestamp').map((f) => f.alias);
    expect([...fields].sort()).toEqual([...dated].sort());
    for (const field of fields) {
      const r = parseFilter(`${field} <= today`, s.filter);
      expect(r.ok ? 'ok' : r.error.message, field).toBe('ok');
    }
  });
});
