// [FILT-17] [DATA-06] [DATA-69] Every fixed-words field, from filter's catalogue: one column rule for reading and writing.
import { BUILTIN_FIELDS, builtinName, fixedWords, isFixedWordsType, literalProblem } from '@cinnabar/filter';
import { describe, expect, it } from 'vitest';
import { FIXED_COLUMNS } from './fixed-column';
import { taskFieldProblem } from './tasks';

const FIXED_FIELDS = BUILTIN_FIELDS.flatMap((f) => (isFixedWordsType(f.type) ? [f.type] : []));

describe('[FILT-17] a fixed-words column', () => {
  it('[FILT-17] the catalogue has fixed-words fields, each a column here', () => {
    expect(FIXED_FIELDS).toEqual(['status', 'kind']);
    expect(Object.keys(FIXED_COLUMNS).sort()).toEqual([...FIXED_FIELDS].sort());
  });

  it.each(FIXED_FIELDS)(
    '[DATA-06] [DATA-69] %s: a write takes its words and refuses any other in literalProblem’s words',
    (type) => {
      const words = fixedWords(type) ?? [];
      for (const w of words) expect(taskFieldProblem(type, w)).toBeNull();
      for (const v of ['', 'maybe', 'Done', 'Reminder'])
        expect(taskFieldProblem(type, v)).toBe(`${builtinName(type)} needs ${literalProblem(type, v)}.`);
    },
  );

  it('[DATA-06] [DATA-69] none: a status must name a word; a task’s kind is stored as none', () => {
    expect(taskFieldProblem('status', null)).toBe('Status needs open or done.');
    expect(taskFieldProblem('kind', null)).toBeNull();
  });

  it.each(FIXED_FIELDS)(
    '[DATA-06] [DATA-69] %s: a known word reads as itself; none or any other, as the default',
    (type) => {
      const column = FIXED_COLUMNS[type];
      const words = fixedWords(type) ?? [];
      for (const w of words) expect(column.of(w)).toBe(w);
      const unset = column.of(null);
      expect(words).toContain(unset);
      expect([undefined, '', 'Done', 'note', 1].map(column.of)).toEqual(Array(5).fill(unset));
      expect([null, ...words].every(column.known)).toBe(true);
      expect(['', 'Done', 'note', 1].some(column.known)).toBe(false);
    },
  );

  it('[DATA-06] [DATA-69] the SQL readers: a status and a kind, as tasks_v reads them', () => {
    expect(FIXED_COLUMNS.status.read('t')).toBe(`CASE WHEN t.status IS 'done' THEN 'done' ELSE 'open' END`);
    expect([FIXED_COLUMNS.status.is('done'), FIXED_COLUMNS.status.is('open', 't')]).toEqual([
      `status IS 'done'`,
      `t.status IS NOT 'done'`,
    ]);
    expect(FIXED_COLUMNS.kind.read()).toBe(`CASE WHEN kind IS 'reminder' THEN 'reminder' ELSE 'task' END`);
  });
});
