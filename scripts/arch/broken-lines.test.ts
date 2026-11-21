import { describe, expect, it } from 'vitest';
import { brokenLines } from './broken-lines';
import { scanFile } from './scan';
import { APP_DISPLAY_NAME } from '../../packages/core/src/app-info';
import { SIGNATURES } from './signatures';

/** Nine command ids of areas the signature knows. */
const COMMAND_IDS = [
  'task.indent',
  'task.outdent',
  'task.delete',
  'view.edit',
  'view.reset',
  'edit.undo',
  'edit.redo',
  'trash.purge',
  'selection.start',
];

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

  it('one hit for a piece, at its first line, and none when a line of it was a hit already', () => {
    const inner = ['const FIELDS = [', "  ...['do_date', 'due_date'],", '  extra,', '];'];
    expect(hitLines('packages/core/src/x.ts', inner, 'builtin-field-list')).toEqual([2]);
  });

  it('a piece’s exception sits on its first line or the line above, as any line’s (docs/architecture.md §7)', () => {
    const fields = ['const FIELDS = new Set([', '  ...FLAG_FIELDS,', "  'do_date',", "  'due_date',", ']);'];
    const scan = (code: string[]) => {
      const r = scanFile('packages/core/src/x.ts', code.join('\n'), only('builtin-field-list'));
      return [r.hits.map((h) => h.line), r.exceptions.map((h) => h.line)];
    };
    const reason = "// arch-exception(builtin-field-list): the patch's own keys";
    expect(scan([reason, ...fields])).toEqual([[], [2]]);
    // above an inner line, it excuses nothing of the piece
    expect(scan([...fields.slice(0, 2), `  ${reason}`, ...fields.slice(2)])).toEqual([[1], []]);
    // an inner line's own hit, excused, is left out of the piece, which is judged on its other lines
    const pair = "  ...['do_date', 'due_date'],";
    expect(scan(['const FIELDS = new Set([', `  ${reason}`, pair, '  ...FLAG_FIELDS,', "  'tags',", ']);'])).toEqual([
      [1],
      [3],
    ]);
    expect(scan(['const FIELDS = new Set([', `  ${reason}`, pair, '  extra,', ']);'])).toEqual([[], [3]]);
  });

  it('command-id-list lets an offeredOf order through in the forms Prettier writes, a long list of ids among them', () => {
    const ids = (n: number) => COMMAND_IDS.slice(0, n).map((id) => `      '${id}',`);
    const apart = [
      '    return offeredOf(',
      '      d.commandsOn(d.now()),',
      '      [',
      "        'task.indent',",
      "        'task.outdent',",
      '      ],',
      '    ).map((id) => menuItem(id));',
    ];
    expect(hitLines('apps/app/src/state/menus.ts', apart, 'command-id-list')).toEqual([]);
    for (const n of [2, 7, 9]) {
      const hugged = ['    return offeredOf(d.commandsOn(d.now()), [', ...ids(n), '    ]).map((id) => menuItem(id));'];
      expect(hitLines('apps/app/src/state/menus.ts', hugged, 'command-id-list'), `${n} ids`).toEqual([]);
      const listed = ['    const order = [', ...ids(n), '    ];'];
      expect(hitLines('apps/app/src/state/menus.ts', listed, 'command-id-list'), `${n} ids`).toEqual([1]);
    }
  });

  it('a template’s HTML comment inside a piece is a comment, as a `//` line is', () => {
    const code = ['  <div>', `    <!-- the '${APP_DISPLAY_NAME}' shell -->`, '    <slot />', '  </div>'];
    expect(hitLines('packages/ui/src/components/X.vue', code, 'literal-display-name')).toEqual([]);
  });

  it('timer-literal and e2e-wait-literal: a delay Prettier wrote on its own line, with its trailing comma', () => {
    const code = ['  setTimeout(', '    () => done(longArgumentsThatPushTheCallPastTheLine),', '    500,', '  );'];
    expect(hitLines('packages/ui/src/x.ts', code, 'timer-literal')).toEqual([1]);
    expect(hitLines('tests/e2e/x.spec.ts', code, 'e2e-wait-literal')).toEqual([1]);
  });
});
