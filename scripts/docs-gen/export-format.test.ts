import { describe, expect, it } from 'vitest';
import { forReaders, generateExportFormat } from './export-format';

describe('the export format reference, for readers outside the project (ADR 265)', () => {
  it.each([
    ['a spec id in parentheses', 'reads as `open` ([DATA-06])', 'reads as `open`'],
    ['several references', 'a done copy ([DATA-57], ADR 200 decision 25)', 'a done copy'],
    ['a reference among words', '(`created_at`, [DATA-37])', '(`created_at`)'],
    ['an emptied parenthesis', 'as on `task` ([EXP-05])', 'as on `task`'],
    ['a link to another spec file', 'its order ([views.md](views.md))', 'its order'],
    [
      'a pointer to behaviour',
      'Types: `text`. Behaviour is specified in [properties.md](properties.md).',
      'Types: `text`.',
    ],
    ['history numbers', 'kept (R-337, B-65; D129)', 'kept'],
    ['a phase', 'a series’ rule. Phase 6', 'a series’ rule.'],
  ])('takes out %s', (_, text, read) => {
    expect(forReaders(text)).toBe(read);
  });

  it.each([
    ['a call', '`toISOString()`’s form'],
    ['a link to a web page', '[RFC 5545](https://www.rfc-editor.org/rfc/rfc5545)'],
    ['words in parentheses', 'a top-level null (no)'],
    ['a timestamp', '`2026-12-26T09:30:00.000Z`'],
    ['a word that holds a letter and digits', 'an option P1, a zone UTC+5'],
  ])('keeps %s', (_, text) => {
    expect(forReaders(text)).toBe(text);
  });

  it('the generated page names no reference, internal name or link into the spec, and nothing is left half taken out', () => {
    const prose = generateExportFormat()
      .replace(/```[\s\S]*?```/g, '') // the example file
      .replace(/`[^`]*`/g, 'CODE'); // code, as written
    expect(
      prose.match(
        /\[[A-Z]+-\d+\]|\bADR\b|\b[A-Z]{2,}-\d+\b|\b[DRQB]-?\d+\b|\*\*\*\*|\]\((?!https?:)[^)]*\)|\.md\b|\(\s*\)|\( |\s[,.;)]|\bEvolu\b|storage layer|see Recurrence|\bDAT\b/g,
      ),
    ).toBeNull();
  });

  it('no table cell on the page ends on a word left hanging when a reference was taken out', () => {
    const cells = generateExportFormat()
      .split('\n')
      .filter((l) => l.startsWith('|') && !l.startsWith('|---'))
      .flatMap((l) =>
        l
          .slice(1, -1)
          .split(/(?<!\\)\|/)
          .map((c) => c.trim()),
      );
    const hanging = /\b(?:since|of|in|by|and|or|the|a|an|to|with|for|from|as|see|per)$|[.,;:(]$/;
    expect(cells.filter((c) => hanging.test(c))).toEqual([]);
  });
});
