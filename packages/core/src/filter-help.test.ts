import { parseFilter } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { FILTER_HELP, FILTER_HELP_NOTES } from './filter-help';
import { loadSchema } from './query';
import { readQuickFilter } from './quick-filter';
import { addMockProperties, createTestCore } from './testing';

describe('Help → Filter syntax', () => {
  it('[UI-60] every code on the page works as the page says (with the usual properties)', async () => {
    const t = createTestCore();
    await addMockProperties(t);
    await t.task({ title: 'Todo app' }); // under:"Todo app" needs the task
    await t.task({ title: 'Home office' });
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
    // The pitfalls' own examples work too.
    for (const text of ['title contains "open"', 'under:"Home office"', 'priority = P1', 'do ≤ today', 'do <= today']) {
      const r = parseFilter(text, s.filter);
      expect(r.ok ? 'ok' : r.error.message, text).toBe('ok');
    }
    expect(FILTER_HELP_NOTES.length).toBeGreaterThan(0);
    // And `P1` alone really isn't a filter, as the page says.
    expect(readQuickFilter('P1', s.filter).kind).toBe('title');
  });

  it('[UI-60] the date fields named in the intro exist', async () => {
    const t = createTestCore();
    const s = await loadSchema(t.ctx);
    for (const field of ['do', 'due', 'deadline', 'completed', 'created']) {
      const r = parseFilter(`${field} <= today`, s.filter);
      expect(r.ok ? 'ok' : r.error.message, field).toBe('ok');
    }
  });
});
