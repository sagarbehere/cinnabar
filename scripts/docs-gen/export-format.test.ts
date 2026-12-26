import { describe, expect, it } from 'vitest';
import { forReaders, generateExportFormat } from './export-format';

describe('the export format reference, for readers outside the project (ADR 265)', () => {
  it.each([
    ['a spec id in parentheses', 'reads as `open` ([DATA-06])', 'reads as `open`'],
    ['several references', 'a done copy ([DATA-57], ADR 200 decision 25)', 'a done copy'],
    ['a reference among words', '(`taskIs`, [DATA-37])', '(`taskIs`)'],
    ['an emptied parenthesis', 'as on `task` ([EXP-05])', 'as on `task`'],
    ['a link to another spec file', 'its order ([views.md](views.md))', 'its order'],
    [
      'a pointer to behaviour',
      'Types: `text`. Behaviour is specified in [properties.md](properties.md).',
      'Types: `text`.',
    ],
  ])('takes out %s', (_, text, read) => {
    expect(forReaders(text)).toBe(read);
  });

  it.each([
    ['a call', '`toISOString()`’s form'],
    ['a link to a web page', '[RFC 5545](https://www.rfc-editor.org/rfc/rfc5545)'],
    ['words in parentheses', 'a top-level null (no)'],
  ])('keeps %s', (_, text) => {
    expect(forReaders(text)).toBe(text);
  });

  it('the generated page names no spec id, ADR, rule bullet or link into the spec', () => {
    const page = generateExportFormat();
    expect(page.match(/\[[A-Z]+-\d+\]|\bADR \d+|\*\*\*\*|\]\((?!https?:)[^)]*\)|\.md\b/g)).toBeNull();
  });
});
