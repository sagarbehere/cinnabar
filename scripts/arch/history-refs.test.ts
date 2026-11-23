import { describe, expect, it } from 'vitest';
import { Linter } from 'eslint';
import { historyReferenceRule, historyReferences } from './history-refs';

describe('ADR 215: what names history in a comment or a test title', () => {
  it('finds review findings, backlog items, questions, delegated decisions and commit hashes', () => {
    expect(historyReferences('R-321: one query per task')).toEqual(['R-321']);
    expect(historyReferences('the walk fix (B-85, D92)')).toEqual(['B-85', 'D92']);
    expect(historyReferences('asked in OQ-07 and Q60, then Q-N')).toEqual(['OQ-07', 'Q60', 'Q-N']);
    expect(historyReferences('review F2 of f2f44dd, review note N1')).toEqual([
      'review F2',
      'f2f44dd',
      'review note N1',
    ]);
    expect(historyReferences('since 9c2a53c3')).toEqual(['9c2a53c3']);
    expect(historyReferences('Review F2, as a sentence starts')).toEqual(['Review F2']);
  });

  it('lets through spec ids, ADRs, colours, words and numbers that only look alike', () => {
    for (const text of [
      '[DROP-05] [UI-108] [DATA-64] [CMD-20]',
      'ADR 215 decision 4',
      'a tint of #c0392b',
      'a facade, a decade, accede', // hex letters with no digit
      '1234567 rows', // hex digits with no letter
      'the ⇧D key, a 3D view, QR codes, QUOTED',
      'sha256 of the file',
      'BR-12 is not a reference', // not a word on its own
    ])
      expect(historyReferences(text), text).toEqual([]);
  });

  it('the rule reads every comment and every test title, in each form a test is written, and nothing else', () => {
    const linter = new Linter();
    const refs = (code: string) =>
      linter
        .verify(code, {
          plugins: { cinnabar: { rules: { 'history-reference': historyReferenceRule as never } } },
          rules: { 'cinnabar/history-reference': 'error' },
        })
        .map((m) =>
          m.ruleId === 'cinnabar/history-reference' ? m.message.slice(1, m.message.indexOf('”')) : m.message,
        );
    const code = [
      '// a line comment, R-1',
      '/* a block comment, B-2 */',
      "it('a title, D3', () => {});",
      "it.each([1])('each, Q4', () => {});",
      "describe.skip('skipped, OQ-05', () => {});",
      "test.step('a step, review F6', () => {});",
      'test(`a template, ${1} R-7`, () => {});',
      "call('a string passed elsewhere, B-8');",
      "RE.test('B-9');",
      '// [UI-17] and ADR 215 stay',
    ].join('\n');
    expect(refs(code)).toEqual(['R-1', 'B-2', 'D3', 'Q4', 'OQ-05', 'review F6', 'R-7']);
  });
});
