import { describe, expect, it } from 'vitest';
import { brokenLines } from './broken-lines';
import { scanFile } from './scan';
import { SIGNATURES } from './signatures';

const only = (id: string) => SIGNATURES.filter((s) => s.id === id);
const hitLines = (file: string, lines: string[], id: string) =>
  scanFile(file, lines.join('\n'), only(id)).hits.map((h) => h.line);

describe('code the formatter broke over lines is read as one line (ADR 215)', () => {
  it('a call, a list and an arrow body are joined from their first line to their closing one; a function body is not', () => {
    const lines = [
      'const x = call(', // 0
      '  first,', // 1
      '  [', // 2
      "    'a',", // 3
      '  ],', // 4
      ');', // 5
      'function f() {', // 6
      '  return 1;', // 7
      '}', // 8
      'const g = (p) =>', // 9
      '  run(p);', // 10
    ];
    expect(brokenLines(lines).map((b) => [b.start, b.end, b.text])).toEqual([
      [9, 10, 'const g = (p) => run(p);'],
      [2, 4, "[ 'a', ],"],
      [0, 5, "const x = call( first, [ 'a', ], );"],
    ]);
  });

  it('a handler passed to a call, or an object’s method, ends the piece at its own first line', () => {
    const lines = ['win.addEventListener(', "  'keydown',", '  (e) => {', '    go(e);', '  },', ');'];
    expect(brokenLines(lines)[0]?.text).toBe("win.addEventListener( 'keydown', (e) => {");
  });

  // The four signatures formatting had blinded, each in the form Prettier writes.
  it('key-handler: a key listener whose event is on the line after `addEventListener(`', () => {
    const code = ['  win.addEventListener(', "    'keydown',", '    (e) => {', '      note(e);', '    },', '  );'];
    expect(hitLines('apps/app/src/x.ts', code, 'key-handler')).toEqual([1]);
  });

  it('command-wrapper-action: a store action whose `d.run(` is on the line after its arrow', () => {
    const code = [
      '  const actions = {',
      '    tags: (p, pick) =>',
      "      d.run('task.setTags', { add: pick.tags }, p),",
      '  };',
    ];
    expect(hitLines('apps/app/src/state/x.ts', code, 'command-wrapper-action')).toEqual([2]);
  });

  it('builtin-field-list: a list of fields written one to a line', () => {
    const code = ['const FIELDS = new Set([', '  ...FLAG_FIELDS,', "  'do_date',", "  'due_date',", ']);'];
    expect(hitLines('packages/core/src/x.ts', code, 'builtin-field-list')).toEqual([1]);
  });

  it('done-copy-by-hand: a copy written by hand, its `repeat_of` lines below the write', () => {
    const code = [
      '  await writtenElsewhere(',
      '    t,',
      "    ids.map((id) => ({ table: 'task' as const, id, values: { status: 'done', repeat_of: series } })),",
      '  );',
    ];
    expect(hitLines('packages/core/src/x.test.ts', code, 'done-copy-by-hand')).toEqual([1]);
  });

  it('command-id-list: a list of command ids written one to a line', () => {
    const code = ['const ids = [', "  'task.delete',", "  'view.edit',", '];'];
    expect(hitLines('apps/app/src/state/x.ts', code, 'command-id-list')).toEqual([1]);
  });

  it('one hit for a piece, at its first line, and none when a line of it was a hit already; its exception may sit inside it', () => {
    const inner = ['const FIELDS = [', "  ...['do_date', 'due_date'],", '  extra,', '];'];
    expect(hitLines('packages/core/src/x.ts', inner, 'builtin-field-list')).toEqual([2]);
    const excused = [
      'const FIELDS = new Set([',
      '  ...FLAG_FIELDS,',
      "  // arch-exception(builtin-field-list): the patch's own keys",
      "  'do_date',",
      "  'due_date',",
      ']);',
    ];
    const r = scanFile('packages/core/src/x.ts', excused.join('\n'), only('builtin-field-list'));
    expect([r.hits.length, r.exceptions.map((h) => h.line)]).toEqual([0, [1]]);
  });
});
